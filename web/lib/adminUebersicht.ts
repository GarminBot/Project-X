// Die Rechnung hinter dem Dashboard auf /admin — rein, ohne Datenbank.
//
// Seit dem 24.09.2026 zeigt /admin nur noch, was der Betreiber taeglich
// braucht: Kosten (gesamt und je Konto), Runclubs, Uebungsvideos,
// Einladungen, Freischaltung und die Gefahrenzone. Alles andere steht auf
// /admin/technik. Wunsch des Betreibers: "90% brauche ich nicht … es soll
// eher wie ein dashboard sein nicht wie jetzt so ein text nach dem anderen."
//
// Was auf dem Dashboard als Zahl oder Satz steht — Prognose, Warnzeile,
// Reihenfolge der Konten, Kurzstatus — ist Rechnung. Sie liegt hier, damit
// ein Test sie ohne Datenbank pruefen kann; die Seite zeigt nur an.

import type { ProbezeitLage } from "./probezeit";

// ── KOSTEN ──────────────────────────────────────────────────────────────────

/**
 * Ab so vielen verstrichenen Tagen gibt es eine Hochrechnung. Vorher waeren
 * ein paar Stunden auf dreissig Tage gestreckt — Rauschen mit Komma.
 */
export const PROGNOSE_AB_TAGEN = 1;

/** Die Tage des Monats, in dem `monatsStart` liegt. */
export function tageImMonat(monatsStart: Date): number {
  return new Date(Date.UTC(monatsStart.getUTCFullYear(), monatsStart.getUTCMonth() + 1, 0)).getUTCDate();
}

/**
 * Hochrechnung auf den Monatsletzten: bisheriger Verbrauch durch die
 * verstrichene Zeit, mal die Tage des Monats.
 *
 * `monatsStart` MUSS dieselbe Grenze sein, mit der `ausgegebenUsd` summiert
 * wurde (lib/usage.ts, monatsStart) — sonst teilt man einen Betrag durch eine
 * Zeitspanne, die nicht zu ihm gehoert.
 */
export function prognoseMonatsende(ausgegebenUsd: number, monatsStart: Date, jetzt: Date): number | null {
  const tage = (jetzt.getTime() - monatsStart.getTime()) / 86_400_000;
  if (!Number.isFinite(tage) || tage < PROGNOSE_AB_TAGEN || !Number.isFinite(ausgegebenUsd)) return null;
  const monat = tageImMonat(monatsStart);
  return (ausgegebenUsd / Math.min(tage, monat)) * monat;
}

/** Der Beginn des Vormonats — derselbe Schnitt wie `monatsStart`, einen Monat frueher. */
export function vormonatsStart(monatsStart: Date): Date {
  return new Date(Date.UTC(monatsStart.getUTCFullYear(), monatsStart.getUTCMonth() - 1, 1));
}

/** "September" — der Monat, in dem `d` liegt (UTC, wie `monatsStart`). */
export function monatsName(d: Date): string {
  return new Intl.DateTimeFormat("de-CH", { month: "long", timeZone: "UTC" }).format(d);
}

/**
 * Ein Betrag fuer das Dashboard: immer zwei Stellen, damit die Spalte buendig
 * steht. `formatUsd` (lib/pricing.ts) zeigt Kleinstbetraege mit drei oder vier
 * Stellen — fuer ein einzelnes Protokoll richtig, in einer Liste untereinander
 * springt dann die Kommastelle.
 */
export function betrag(usd: number): string {
  if (!Number.isFinite(usd) || usd <= 0) return "$0.00";
  if (usd < 0.005) return "< $0.01";
  return `$${usd.toFixed(2)}`;
}

/** Eine Hochrechnung ist keine Messung — eine Stelle weniger, und das ≈ davor. */
export function ungefaehr(usd: number): string {
  return `≈ $${usd >= 10 ? Math.round(usd) : usd.toFixed(1)}`;
}

export type KontoKosten = { usd: number; aufrufe: number; chatUsd: number };

/**
 * Jedes Konto eine Zeile — auch eines ohne einen einzigen Aufruf, denn die
 * Liste ist zugleich die Kontenliste (die Freischaltung haengt an ihr).
 * Teuerste zuerst; bei Gleichstand der Name, damit nichts springt.
 * `anteil` ist die Balkenlaenge relativ zum teuersten Konto.
 */
export function kostenZeilen<T extends { userId: string; name: string }>(
  konten: readonly T[],
  kosten: ReadonlyMap<string, KontoKosten>,
): (T & KontoKosten & { anteil: number })[] {
  const zeilen = konten.map((k) => {
    const c = kosten.get(k.userId);
    return { ...k, usd: c?.usd ?? 0, aufrufe: c?.aufrufe ?? 0, chatUsd: c?.chatUsd ?? 0 };
  });
  zeilen.sort((a, b) => b.usd - a.usd || a.name.localeCompare(b.name, "de"));
  const max = zeilen[0]?.usd ?? 0;
  return zeilen.map((z) => ({ ...z, anteil: max > 0 ? z.usd / max : 0 }));
}

/**
 * Zwei Konten mit demselben Namen (der Betreiber hat ein Testkonto, das auch
 * "Fynn" heisst) waeren in der Liste nicht zu unterscheiden — und in der
 * Gefahrenzone ist genau das die Verwechslung, die nicht passieren darf.
 * Doppelte Namen bekommen deshalb die Adresse dazu; alle anderen nicht.
 */
export function mitZusatz<T extends { userId: string; name: string; email: string }>(
  konten: readonly T[],
): (T & { zusatz: string | null })[] {
  const zaehler = new Map<string, number>();
  for (const k of konten) zaehler.set(k.name.trim().toLowerCase(), (zaehler.get(k.name.trim().toLowerCase()) ?? 0) + 1);
  return konten.map((k) => ({ ...k, zusatz: (zaehler.get(k.name.trim().toLowerCase()) ?? 0) > 1 ? k.email : null }));
}

// ── WARNZEILE ───────────────────────────────────────────────────────────────

/**
 * Laeuft der Hintergrund-Takt? Ohne ihn geht keine Rueckmeldung nach dem
 * Training raus, keine Erinnerung, kein Alarm, kein Uhr-Push.
 *
 * Dieselbe Funktion fuer das Dashboard und fuer /admin/technik — zwei Kopien
 * derselben Schwelle waeren genau die Drift, bei der eine Seite gruen zeigt,
 * waehrend die andere laengst rot ist.
 */
export function taktLage(alterMin: number | null, grenzeMin: number): { tot: boolean; text: string } {
  if (alterMin === null) return { tot: true, text: "Es ist noch nie ein Tick angekommen." };
  if (alterMin > grenzeMin) return { tot: true, text: `Letzter Tick ${vorDauer(alterMin)} (erwartet: höchstens ${grenzeMin} Minuten).` };
  return { tot: false, text: `läuft — letzter Tick vor ${alterMin} Min.` };
}

/** "vor 95 Minuten", "vor 5 Stunden", "vor 30 Tagen" — "vor 43155 Minuten" liest niemand. */
function vorDauer(min: number): string {
  if (min <= 120) return `vor ${min} Minuten`;
  const std = Math.round(min / 60);
  if (std < 48) return `vor ${std} Stunden`;
  return `vor ${Math.round(std / 24)} Tagen`;
}

/** Ab welchem Anteil der Gesamtgrenze die Warnzeile erscheint (wie der Budget-Alarm). */
export const GESAMT_WARNANTEIL = 0.8;

export type Warnung = { art: "gefahr" | "warnung"; text: string };

/**
 * Die Warnzeile oben auf dem Dashboard. Leer heisst: nichts zu tun — dann
 * steht dort nur der gruene Punkt.
 *
 * Bewusst NUR, was sofort Handeln verlangt und die ganze Installation
 * betrifft: der Takt (sonst passiert im Hintergrund nichts) und das Geld
 * (Gesamtgrenze, Notbremse einzelner Konten). Alles Weitere steht auf
 * /admin/technik und wird dort gesucht, wenn etwas auffaellt.
 */
export function warnungen(e: {
  takt: { tot: boolean; text: string };
  gesamtUsd: number;
  gesamtGrenzeUsd: number;
  notbremseUsd: number;
  /** Namen der Konten, deren Monatsverbrauch die Notbremse erreicht hat. */
  kontenUeberNotbremse: readonly string[];
}): Warnung[] {
  const w: Warnung[] = [];
  if (e.takt.tot) {
    w.push({
      art: "gefahr",
      text: `Der Hintergrund-Takt liefert nicht. ${e.takt.text} Ohne ihn fallen Rückmeldung nach dem Training, Erinnerungen, Alarme und der Uhr-Push aus.`,
    });
  }
  const anteil = e.gesamtGrenzeUsd > 0 ? e.gesamtUsd / e.gesamtGrenzeUsd : 0;
  if (anteil >= 1) {
    w.push({
      art: "gefahr",
      text: `Gesamtgrenze erreicht ($${e.gesamtUsd.toFixed(2)} von $${e.gesamtGrenzeUsd.toFixed(0)}): kein Modellaufruf mehr, bis der Monat wechselt oder COACH_GESAMT_BUDGET_USD steigt.`,
    });
  } else if (anteil >= GESAMT_WARNANTEIL) {
    w.push({
      art: "warnung",
      text: `Die Kosten stehen bei ${Math.round(anteil * 100)} % der Gesamtgrenze ($${e.gesamtUsd.toFixed(2)} von $${e.gesamtGrenzeUsd.toFixed(0)}). Ab 100 % stoppt jeder Modellaufruf.`,
    });
  }
  if (e.kontenUeberNotbremse.length > 0) {
    w.push({
      art: "gefahr",
      text: `Notbremse greift bei ${e.kontenUeberNotbremse.join(", ")} (über $${e.notbremseUsd.toFixed(0)} im Monat): nur noch eine Antwort am Tag, keine ungefragten Nachrichten.`,
    });
  }
  return w;
}

// ── RUNCLUBS ────────────────────────────────────────────────────────────────

const WOCHENTAG = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];

/** Der naechste Lauf eines Clubs: "heute, 18:30" · "morgen, 07:00" · "Di 30.09., 18:30". */
export function laufText(datum: string, zeit: string | null, heute: string): string {
  const uhr = zeit ? `, ${zeit.slice(0, 5)}` : "";
  if (datum === heute) return `heute${uhr}`;
  const [hj, hm, ht] = heute.split("-").map(Number);
  if (datum === new Date(Date.UTC(hj, hm - 1, ht + 1)).toISOString().slice(0, 10)) return `morgen${uhr}`;
  const [j, m, t] = datum.split("-").map(Number);
  const wt = WOCHENTAG[new Date(Date.UTC(j, m - 1, t)).getUTCDay()];
  return `${wt} ${String(t).padStart(2, "0")}.${String(m).padStart(2, "0")}.${uhr}`;
}

// ── KURZSTATUS JE KONTO ─────────────────────────────────────────────────────

export type StatusTon = "gut" | "neutral" | "warn" | "schlecht";

/** "2026-11-23" -> "23.11.2026" */
function tagText(iso: string): string {
  const [j, m, t] = iso.split("-");
  return `${t}.${m}.${j}`;
}

/**
 * Ein paar Worte statt des ganzen Satzes aus probezeitText — der steht als
 * Tooltip daneben. Auf dem Dashboard zaehlt, was der Betreiber mit dem Konto
 * tun kann: frei, in der Probezeit, bezahlt, oder haengt in der Einrichtung.
 */
export function kurzStatus(lage: ProbezeitLage, eingerichtet: boolean): { text: string; ton: StatusTon } {
  if (!eingerichtet) return { text: "Einrichtung offen", ton: "warn" };
  switch (lage.status) {
    case "keine-einrichtung":
      return { text: "Einrichtung offen", ton: "warn" };
    case "abo": {
      const plan = lage.abo.plan === "jahr" ? "jährlich" : lage.abo.plan === "monat" ? "monatlich" : "";
      if (lage.abo.verzug) return { text: "Abo · Zahlung offen", ton: "schlecht" };
      return { text: `Abo${plan ? ` ${plan}` : ""}${lage.abo.kuendigt ? " · gekündigt" : ""}`, ton: "gut" };
    }
    case "pausiert":
      return { text: `Abo pausiert bis ${tagText(lage.bis)}${lage.abo.kuendigt ? " · gekündigt" : ""}`, ton: "neutral" };
    case "freigeschaltet":
      return lage.bis == null
        ? { text: "freigeschaltet", ton: "gut" }
        : { text: `frei bis ${tagText(lage.bis)}`, ton: lage.hinweis ? "warn" : "gut" };
    case "laeuft":
      return { text: `Probezeit · Tag ${lage.tag}/${lage.laenge}`, ton: lage.hinweis ? "warn" : "neutral" };
    case "abgelaufen":
      return { text: "Probezeit abgelaufen", ton: "schlecht" };
  }
}
