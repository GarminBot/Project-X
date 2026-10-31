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
//                Daten geliefert. Wann, steht in `geliefert`.
//   bald       — alles andere: gebaut, aber nie geliefert; Schluessel fehlen;
//                Antrag offen.
// „Gebaut“, „gegen die Doku geprueft“, „Schluessel gesetzt“ oder „Beta“ sind
// keine Stufe. Was ein Athlet oder Besucher liest, sagt verfuegbar oder bald.
// Verfuegbar ohne Lieferung gibt es nur als benannte `ausnahme`, hoechstens
// einmal (tests/geraeteStand).
//
// Die Schluessel in Vercel sind „sensitive“ und lassen sich nicht auslesen.
// Pruefen heisst deshalb: in der Produktion nachsehen, ob eine Verbindung
// Daten geliefert hat (connections.meta.letzteLieferung, nur lesend) — nicht
// den Code lesen und nicht die Variablennamen zaehlen.
//
// ── WER DARAN HAENGT ────────────────────────────────────────────────────────
//
// /verbindungen (Knopf nur bei verfuegbar; unter „Bald“ sieht nur der
// Betreiber den Weg zum Testen), die Verbindungskarte im Chat (ueber
// lib/verbindungsStatus.ts — die Karte laeuft im Browser und importiert diese
// Datei NICHT, sonst laegen die Belege im JavaScript jedes Athleten), der
// Coach-Kontext („kommt bald“ statt „verbinde es auf /verbindungen“), das
// Wissen des Marketings und seine Pruefung, die Startseite der App
// (content/landing.md, Waechter) und die Website ({{geraete_verfuegbar}},
// {{geraete_bald}}, die Zahl auf der Startseite). Der Launch-Film zeigt die
// verfuegbaren Namen EINGEBRANNT — aendert sich diese Liste, muss er neu
// gerendert werden (site/tests/film).
//
// Die Website liest die Liste per Regex aus dieser Datei (site/lib/zahlen.ts),
// weil sie die Module der App nicht importieren kann: name und stand stehen
// deshalb in jedem Eintrag zuerst und in dieser Folge. site/tests/geraete.test
// haelt die gelesene Liste an dieser hier. Keine Importe in dieser Datei.

export type GeraeteStand = "verfuegbar" | "bald";

export type Geraet = {
  /** Wie App und Website das Geraet nennen. */
  name: string;
  stand: GeraeteStand;
  /** Die Kennungen in connections.provider (und calendars.provider), die dazugehoeren. */
  anbieter: readonly string[];
  /**
   * Der Tag (TT.MM.JJJJ), an dem ein echtes Konto zuletzt nachweislich
   * geliefert hat — null heisst nie. "verfuegbar" verlangt ein Datum.
   */
  geliefert: string | null;
  /**
   * Nur bei "verfuegbar" ohne Lieferung: wer das wann entschieden hat und bis
   * wann es gilt. Hoechstens EIN Eintrag darf das tragen (tests/geraeteStand).
   */
  ausnahme?: string;
  /** Was die Lieferung belegt — oder was fehlt. Nur fuer den Betreiber, nie im Browser. */
  beleg: string;
};

export const GERAETE: readonly Geraet[] = [
  {
    name: "Garmin",
    stand: "verfuegbar",
    anbieter: ["garmin"],
    geliefert: "29.10.2026",
    beleg: "29.10.2026: liefert bei echten Athleten jeden Tag (Produktion, nur lesend gezählt).",
  },
  {
    name: "Strava",
    stand: "verfuegbar",
    anbieter: ["strava"],
    geliefert: "29.10.2026",
    beleg: "29.10.2026: liefert bei echten Athleten jeden Tag, neue Aktivitäten per Push.",
  },
  {
    name: "Apple Health",
    stand: "verfuegbar",
    anbieter: ["apple_health"],
    geliefert: "29.10.2026",
    beleg: "29.10.2026: liefert bei echten Athleten über die Sync-App (Installation über TestFlight).",
  },
  {
    name: "Polar",
    stand: "verfuegbar",
    anbieter: ["polar"],
    geliefert: "18.10.2026",
    beleg: "18.10.2026: Testkonto gegen Polars Server verbunden, VO2max kam an (CLAUDE-HISTORIE.md). Am 29.10. niemand verbunden.",
  },
  {
    name: "Kalender",
    stand: "verfuegbar",
    anbieter: ["apple_calendar", "caldav", "ics_feed", "google_calendar", "microsoft_calendar"],
    geliefert: "29.10.2026",
    beleg:
      "29.10.2026: Apple (CalDAV) und ICS-Abo liefern bei echten Athleten; Google und Outlook mit dem Testkonto des Betreibers vom 10.09. bis 23.10.2026, Termine kamen an. Google zeigt beim Verbinden noch den Hinweis „nicht geprüft“.",
  },
  {
    name: "Telegram",
    stand: "verfuegbar",
    anbieter: ["telegram"],
    geliefert: "29.10.2026",
    beleg: "29.10.2026: bei echten Athleten verknüpft, Nachrichten in beide Richtungen.",
  },
  {
    name: "WhatsApp",
    stand: "verfuegbar",
    anbieter: ["whatsapp"],
    geliefert: "29.10.2026",
    beleg: "Seit 12.10.2026 mit einem Athleten, Nachrichten in beide Richtungen (am 29.10. nachgesehen).",
  },
  {
    name: "Intervals.icu",
    stand: "verfuegbar",
    anbieter: ["intervals"],
    geliefert: null,
    ausnahme:
      "Fynn, 29.10.2026: bleibt verfügbar (Website, Launch-Film), bis die Session „Intervals.icu testen und verbindbar machen“ es mit einem echten Konto belegt oder auf bald stellt.",
    beleg: "29.10.2026: noch nie mit einem echten Konto gelaufen (keine Verbindung, kein Push).",
  },
  {
    name: "WHOOP",
    stand: "bald",
    anbieter: ["whoop"],
    geliefert: null,
    beleg: "29.10.2026: keine Schlüssel in Vercel (WHOOP_CLIENT_ID/SECRET fehlen), nie verbunden.",
  },
  {
    name: "Oura",
    stand: "bald",
    anbieter: ["oura"],
    geliefert: null,
    beleg: "29.10.2026: keine Schlüssel in Vercel (OURA_CLIENT_ID/SECRET fehlen), nie verbunden.",
  },
  {
    name: "COROS",
    stand: "bald",
    anbieter: ["coros"],
    geliefert: null,
    beleg: "29.10.2026: Partnerantrag offen, keine Schlüssel in Vercel, nie verbunden.",
  },
  {
    name: "Suunto",
    stand: "bald",
    anbieter: ["suunto"],
    geliefert: null,
    beleg: "29.10.2026: Partnerprogramm, keine Schlüssel in Vercel, nie verbunden.",
  },
  {
    name: "Wahoo",
    stand: "bald",
    anbieter: ["wahoo"],
    geliefert: null,
    beleg:
      "29.10.2026: Schlüssel seit 07.09.; das Testkonto war verbunden und der Push lief, aber nie eine echte Aufzeichnung. Wahoos Freigabe für die Produktion nicht belegt.",
  },
  {
    name: "Google Health (Fitbit, Pixel Watch)",
    stand: "bald",
    anbieter: ["google_health"],
    geliefert: null,
    beleg:
      "29.10.2026: Schlüssel seit 21.09.; die einzige Verbindung (Testkonto) lieferte nie Daten (ACCOUNT_NOT_LINKED, Konto ohne Fitbit).",
  },
  {
    // Die Sync-App auf Android: sie liest Health Connect, also alles, was
    // Samsung Health, Zepp (Amazfit), Mi Fitness & Co. auf dem Telefon
    // ablegen. Die Namen in der Klammer sind die Suchworte (suchworte()).
    name: "Health Connect (Samsung, Zepp, Xiaomi)",
    stand: "bald",
    anbieter: ["health_connect"],
    geliefert: null,
    beleg: "31.10.2026: Sync-App für Android (Health Connect) gebaut, noch kein Android-Build verteilt, nie mit einem echten Konto geliefert.",
  },
  {
    name: "Zwift",
    stand: "bald",
    anbieter: ["zwift"],
    geliefert: null,
    beleg: "29.10.2026: inoffizieller Login, nie mit einem echten Konto gelaufen.",
  },
  {
    name: "MyWhoosh",
    stand: "bald",
    anbieter: ["mywhoosh"],
    geliefert: null,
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

// ── IST EIN BALD-GERAET IM TEXT ALS VERBINDBAR GENANNT? ─────────────────────
//
// Bis zum 29.10.2026 standen "suunto" und "wahoo" als WORT auf den
// Verbotslisten (Website, Startseite der App, Marketing), weil die Website sie
// gar nicht nannte. Seither stehen alle gebauten Geraete auf der Website unter
// "Bald" (Entscheid Fynn) — ein Wortverbot sperrte genau diese Zeile. Gesperrt
// ist jetzt die Aussage, nicht der Name, und zwar je NENNUNG: ein "bald" deckt
// ein Geraet nur, wenn zwischen beiden nichts den Satz in zwei Aussagen teilt.
// „Wahoo verbindest du heute, bald auch WHOOP“ deckt Wahoo nicht.

/** Wie ein Geraet im Text heissen kann: der Name ohne Klammer und, was in der Klammer steht. */
export function suchworte(g: Geraet): string[] {
  const m = /^(.*?)\s*\((.*)\)\s*$/.exec(g.name);
  if (!m) return [g.name];
  return [m[1], ...m[2].split(",").map((s) => s.trim())].filter(Boolean);
}

/** Ein Suchwort als Muster: Leerzeichen oder Bindestrich („Google-Health-App“), Genitiv und Plural („Ouras“, „WHOOPs“). */
function muster(wort: string): RegExp {
  const kern = wort.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "[\\s-]");
  return new RegExp(`(?<![a-zäöü])${kern}s?(?![a-zäöü])`, "gi");
}

/** Was eine Nennung als "kommt erst" ausweist. */
const BALD_WORT = /(?<![a-zäöü])(bald|demnächst)(?![a-zäöü])|noch nicht/gi;
/** Was zwischen Geraet und "bald" steht und den Satz in zwei Aussagen teilt — in beide Richtungen. */
const TRENNER = /;|(?<![a-zäöü])(heute|jetzt|schon|bereits|sofort)(?![a-zäöü])/i;
/**
 * Ein Verb trennt nur, wenn "bald" NACH dem Geraet kommt: in „Suunto
 * verbindest du, bald auch Oura“ gehoert das Verb zu Suunto; in „Bald
 * verbindest du auch COROS“ steht es unter dem "bald".
 */
const VERB = /verbind|koppel|synchron|importier/i;
/** Abkuerzungen, an deren Punkt kein Satz endet („z. B. COROS“). */
const ABKUERZUNG = /(?<![a-zäöü])[zduo]\.\s?[bhaä]\.|(?<![a-zäöü])(bzw|ca|usw|etc|evtl|inkl|ggf|vgl|bspw|nr)\./gi;
/** Was eine Verbindung behauptet: Sniixx liest, verbindet, importiert, es fliesst in den Plan. */
const VERBINDUNGS_AUSSAGE =
  /verbind|koppel|synchron|importier|anschliess|unterstütz|liefer|fliess|(?<![a-zäöü])(liest|lesen)(?![a-zäöü])|funktioniert mit|(mit|in|über) sniixx|in deinen plan/i;

function saetze(text: string): string[] {
  const ohnePunkte = text.replace(ABKUERZUNG, (m) => m.replace(/\./g, ""));
  return ohnePunkte
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function ungedeckteNennungen(text: string): { name: string; satz: string }[] {
  const treffer: { name: string; satz: string }[] = [];
  for (const satz of saetze(text)) {
    const marken = [...satz.matchAll(BALD_WORT)].map((m) => ({ von: m.index, bis: m.index + m[0].length }));
    for (const g of GERAETE.filter((x) => x.stand === "bald")) {
      const nennungen = suchworte(g).flatMap((w) => [...satz.matchAll(muster(w))].map((m) => ({ von: m.index, bis: m.index + m[0].length })));
      const gedeckt = (n: { von: number; bis: number }) =>
        marken.some((k) => {
          if (k.bis <= n.von) return !TRENNER.test(satz.slice(k.bis, n.von));
          const dazwischen = satz.slice(n.bis, k.von);
          return !TRENNER.test(dazwischen) && !VERB.test(dazwischen);
        });
      if (nennungen.some((n) => !gedeckt(n))) treffer.push({ name: g.name, satz });
    }
  }
  return treffer;
}

/**
 * Streng, fuer unsere eigenen Texte (Website, Startseite der App): jede
 * Nennung eines Bald-Geraets braucht ihr "bald", "demnächst" oder "noch
 * nicht". Wer ein Bald-Geraet anders nennt, gehoert in die Bald-Zeile.
 */
export function baldOhneBald(text: string): { name: string; satz: string }[] {
  return ungedeckteNennungen(text);
}

/**
 * Fuer das Marketing: gesperrt ist nur, was eine Verbindung BEHAUPTET („Sniixx
 * liest deinen Suunto“). Eine blosse Nennung bleibt erlaubt — ein
 * Wissensartikel darf schreiben, dass ein Oura-Ring nachts die HRV misst, und
 * ein Vergleich darf WHOOP nennen (lib/marketing/pruefung.ts, SUPERLATIV).
 */
export function baldAlsVerbindbar(text: string): { name: string; satz: string }[] {
  return ungedeckteNennungen(text).filter((t) => VERBINDUNGS_AUSSAGE.test(t.satz));
}
