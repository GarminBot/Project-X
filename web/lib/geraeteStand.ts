// Welche Geraete und Dienste ein Athlet HEUTE verbinden kann — und welche
// erst bald. Die EINE Quelle fuer App und Website.
//
// ── WARUM ES DIESE DATEI GIBT (29.10.2026) ──────────────────────────────────
//
// Bis hierher sagte jede Stelle ihren eigenen Stand: die Website „im Einsatz
// (Beta)“, „vorbereitet“, „beantragt“, die App-Startseite „gebaut, aber noch
// nicht in Betrieb“, und /verbindungen bot jeden Anbieter mit gesetzten
// Schluesseln zum Verbinden an — auch Wahoo, Google Health, Zwift und
// MyWhoosh, die nie bei einem echten Konto geliefert hatten. Fynn: „es steht
// teilweise, dass es möglich ist zu verbinden, aber noch niemand das benutzt
// oder dass apple health beta ist... das ist falsch so“.
//
// ── DIE REGEL ───────────────────────────────────────────────────────────────
//
// Zwei Stufen, keine dritte:
//   verfuegbar — ein echtes Konto hat mit den Schluesseln der Produktion
//                Daten geliefert. Wann, steht im Beleg.
//   bald       — alles andere: gebaut, aber nie geliefert; Schluessel fehlen;
//                Antrag offen.
// „Gebaut“, „gegen die Doku geprueft“, „Schluessel gesetzt“ oder „Beta“ sind
// keine Stufe. Was ein Athlet oder Besucher liest, sagt verfuegbar oder bald.
//
// Die Schluessel in Vercel sind „sensitive“ und lassen sich nicht auslesen.
// Pruefen heisst deshalb: in der Produktion nachsehen, ob eine Verbindung
// Daten geliefert hat (connections.meta.letzteLieferung, nur lesend) — nicht
// den Code lesen und nicht die Variablennamen zaehlen.
//
// ── WER DARAN HAENGT ────────────────────────────────────────────────────────
//
// /verbindungen (Knopf nur bei verfuegbar; unter „Bald“ sieht nur der
// Betreiber den Weg zum Testen), die Verbindungskarte im Chat, der
// Coach-Kontext („kommt bald“ statt „verbinde es auf /verbindungen“), das
// Wissen des Marketings, die Startseite der App (content/landing.md, Waechter)
// und die Website ({{geraete_verfuegbar}}, {{geraete_bald}}, die Zahl auf der
// Startseite). Der Launch-Film zeigt die verfuegbaren Namen EINGEBRANNT —
// aendert sich diese Liste, muss er neu gerendert werden (site/tests/film).
//
// Die Website liest die Liste per Regex aus dieser Datei (site/lib/zahlen.ts),
// weil sie die Module der App nicht importieren kann: name und stand stehen
// deshalb in jedem Eintrag zuerst und in dieser Folge. site/tests/geraete.test
// haelt die gelesene Liste an dieser hier. Keine Importe in dieser Datei —
// die Karte im Chat laeuft im Browser.

export type GeraeteStand = "verfuegbar" | "bald";

export type Geraet = {
  /** Wie App und Website das Geraet nennen. */
  name: string;
  stand: GeraeteStand;
  /** Die Kennungen in connections.provider (und calendars.provider), die dazugehoeren. */
  anbieter: readonly string[];
  /** Wann und wie es mit einem echten Konto gelaufen ist — oder was fehlt. Nur fuer den Betreiber. */
  beleg: string;
};

export const GERAETE: readonly Geraet[] = [
  {
    name: "Garmin",
    stand: "verfuegbar",
    anbieter: ["garmin"],
    beleg: "29.10.2026: liefert bei echten Athleten jeden Tag (Produktion, nur lesend gezählt).",
  },
  {
    name: "Strava",
    stand: "verfuegbar",
    anbieter: ["strava"],
    beleg: "29.10.2026: liefert bei echten Athleten jeden Tag, neue Aktivitäten per Push.",
  },
  {
    name: "Apple Health",
    stand: "verfuegbar",
    anbieter: ["apple_health"],
    beleg: "29.10.2026: liefert bei echten Athleten über die Sync-App (Installation über TestFlight).",
  },
  {
    name: "Polar",
    stand: "verfuegbar",
    anbieter: ["polar"],
    beleg: "18.10.2026: Testkonto gegen Polars Server verbunden, VO2max kam an (CLAUDE-HISTORIE.md). Am 29.10. niemand verbunden.",
  },
  {
    name: "Kalender",
    stand: "verfuegbar",
    anbieter: ["apple_calendar", "caldav", "ics_feed", "google_calendar", "microsoft_calendar"],
    beleg:
      "29.10.2026: Apple (CalDAV) und ICS-Abo liefern bei echten Athleten; Google und Outlook mit dem Testkonto des Betreibers vom 10.09. bis 23.10.2026, Termine kamen an. Google zeigt beim Verbinden noch den Hinweis „nicht geprüft“.",
  },
  {
    name: "Telegram",
    stand: "verfuegbar",
    anbieter: ["telegram"],
    beleg: "29.10.2026: bei echten Athleten verknüpft, Nachrichten in beide Richtungen.",
  },
  {
    name: "WhatsApp",
    stand: "verfuegbar",
    anbieter: ["whatsapp"],
    beleg: "Seit 12.10.2026 mit einem Athleten, Nachrichten in beide Richtungen (am 29.10. nachgesehen).",
  },
  {
    // Die Ausnahme von der Regel, ausdruecklich: Fynn hat am 29.10.2026
    // entschieden, dass Intervals.icu stehen bleibt (Website, Film), bis die
    // Session „Intervals.icu testen und verbindbar machen“ es belegt — oder
    // es auf bald stellt und den Film neu rendern laesst.
    name: "Intervals.icu",
    stand: "verfuegbar",
    anbieter: ["intervals"],
    beleg:
      "29.10.2026: noch nie mit einem echten Konto gelaufen (keine Verbindung, kein Push). Bleibt auf Fynns Entscheid stehen, bis der Test in eigener Session belegt ist.",
  },
  {
    name: "WHOOP",
    stand: "bald",
    anbieter: ["whoop"],
    beleg: "29.10.2026: keine Schlüssel in Vercel (WHOOP_CLIENT_ID/SECRET fehlen), nie verbunden.",
  },
  {
    name: "Oura",
    stand: "bald",
    anbieter: ["oura"],
    beleg: "29.10.2026: keine Schlüssel in Vercel (OURA_CLIENT_ID/SECRET fehlen), nie verbunden.",
  },
  {
    name: "COROS",
    stand: "bald",
    anbieter: ["coros"],
    beleg: "29.10.2026: Partnerantrag offen, keine Schlüssel in Vercel, nie verbunden.",
  },
  {
    name: "Suunto",
    stand: "bald",
    anbieter: ["suunto"],
    beleg: "29.10.2026: Partnerprogramm, keine Schlüssel in Vercel, nie verbunden.",
  },
  {
    name: "Wahoo",
    stand: "bald",
    anbieter: ["wahoo"],
    beleg:
      "29.10.2026: Schlüssel seit 07.09.; das Testkonto war verbunden und der Push lief, aber nie eine echte Aufzeichnung. Wahoos Freigabe für die Produktion nicht belegt.",
  },
  {
    name: "Google Health (Fitbit, Pixel Watch)",
    stand: "bald",
    anbieter: ["google_health"],
    beleg:
      "29.10.2026: Schlüssel seit 21.09.; die einzige Verbindung (Testkonto) lieferte nie Daten (ACCOUNT_NOT_LINKED, Konto ohne Fitbit).",
  },
  {
    name: "Zwift",
    stand: "bald",
    anbieter: ["zwift"],
    beleg: "29.10.2026: inoffizieller Login, nie mit einem echten Konto gelaufen.",
  },
  {
    name: "MyWhoosh",
    stand: "bald",
    anbieter: ["mywhoosh"],
    beleg: "29.10.2026: inoffizieller Login, nie mit einem echten Konto gelaufen.",
  },
];

/** Der Eintrag, zu dem eine Kennung aus connections.provider gehoert. */
export function geraetZu(anbieter: string): Geraet | undefined {
  return GERAETE.find((g) => g.anbieter.includes(anbieter));
}

/**
 * Darf ein Athlet diesen Anbieter verbinden? Unbekannt heisst NEIN: ein neuer
 * Anbieter erscheint erst mit Eintrag und Beleg (tests/geraeteStand).
 */
export function istVerfuegbar(anbieter: string): boolean {
  return geraetZu(anbieter)?.stand === "verfuegbar";
}

/**
 * Die Aufteilung auf /verbindungen, als reine Funktion (tests/geraeteStand).
 *
 *   offene         — der Verbinden-Knopf fuer jeden: belegt und mit Schluesseln.
 *                    Eine angefangene Einrichtung bleibt hier, damit sie sich
 *                    abschliessen oder trennen laesst.
 *   bald           — noch nicht belegt. Der Athlet liest Name und Beschreibung,
 *                    der Betreiber dazu den Beleg und den Weg zum Testen.
 *   ohneSchluessel — belegt, aber hier ohne Schluessel: kein "bald", sondern
 *                    ein Betriebsfehler. Nur der Betreiber sieht ihn.
 * Was schon verbunden ist (aktiv), steht in keiner der drei.
 */
export function teileAnbieter<T extends { id: string; envReady: boolean }>(
  liste: readonly T[],
  lage: { aktiv: (p: T) => boolean; inEinrichtung: (p: T) => boolean },
): { offene: T[]; bald: T[]; ohneSchluessel: T[] } {
  const nichtAktiv = liste.filter((p) => !lage.aktiv(p));
  const offene = nichtAktiv.filter((p) => p.envReady && (istVerfuegbar(p.id) || lage.inEinrichtung(p)));
  return {
    offene,
    bald: nichtAktiv.filter((p) => !offene.includes(p) && !istVerfuegbar(p.id)),
    ohneSchluessel: nichtAktiv.filter((p) => !p.envReady && istVerfuegbar(p.id)),
  };
}

/** Die Namen einer Stufe, in der Folge dieser Liste (als Satz: aufzaehlung() aus lib/verbindungenKlartext.ts). */
export function namenMitStand(stand: GeraeteStand): string[] {
  return GERAETE.filter((g) => g.stand === stand).map((g) => g.name);
}

/** Wie ein Geraet im Text heissen kann: der Name ohne Klammer und, was in der Klammer steht. */
function suchworte(g: Geraet): string[] {
  const m = /^(.*?)\s*\((.*)\)\s*$/.exec(g.name);
  if (!m) return [g.name];
  return [m[1], ...m[2].split(",").map((s) => s.trim())].filter(Boolean);
}

const BALD_WORT = /(?<![a-zäöü])(bald|demnächst)(?![a-zäöü])/i;

/**
 * Saetze, die ein Geraet unter "Bald" nennen, ohne "bald" oder "demnächst"
 * zu sagen — also so, als liesse es sich heute verbinden.
 *
 * Bis zum 29.10.2026 standen "suunto" und "wahoo" als WORT auf den
 * Verbotslisten (Website, Startseite der App, Marketing), weil die Website
 * sie gar nicht nannte. Seither stehen alle gebauten Geraete auf der Website
 * unter "Bald" (Entscheid Fynn) — ein Wortverbot sperrte genau diese Zeile.
 * Gesperrt ist jetzt die Aussage, nicht der Name: lib/marketing/pruefung.ts
 * und die Waechter von Website und App rufen diese eine Funktion.
 */
export function baldOhneBald(text: string): { name: string; satz: string }[] {
  const treffer: { name: string; satz: string }[] = [];
  const saetze = text.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
  for (const g of GERAETE.filter((x) => x.stand === "bald")) {
    const worte = suchworte(g).map((w) => new RegExp(`(?<![a-zäöü])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![a-zäöü])`, "i"));
    for (const satz of saetze) {
      if (worte.some((w) => w.test(satz)) && !BALD_WORT.test(satz)) treffer.push({ name: g.name, satz });
    }
  }
  return treffer;
}
