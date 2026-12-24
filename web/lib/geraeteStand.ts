// Welche Geraete und Dienste ein Athlet HEUTE verbinden kann — und welche
// erst bald. Die EINE Quelle fuer App und Website.
//
// ── WARUM ES DIESE DATEI GIBT (29.10.2026) ──────────────────────────────────
//
// Bis hierher sagte jede Stelle ihren eigenen Stand: die Website „im Einsatz
// (Beta)“, „vorbereitet“, „beantragt“, die App-Startseite „gebaut, aber noch
// nicht in Betrieb“. Fynn: „es steht teilweise, dass es möglich ist zu
// verbinden, aber noch niemand das benutzt oder dass apple health beta ist...
// das ist falsch so“.
//
// ── DIE REGEL (seit 03.11.2026) ─────────────────────────────────────────────
//
// Zwei Stufen, keine dritte:
//   verfuegbar — ein Athlet kann es heute verbinden: die Schluessel der
//                Produktion sind gesetzt oder es braucht keine, und die
//                Anmeldung ist geprueft. Ob schon ein echtes Konto geliefert
//                hat, steht in `geliefert` — Wissen fuer den Betreiber, kein
//                Kriterium.
//   bald       — laesst sich heute gar nicht verbinden. Was fehlt (Schluessel,
//                Freigabe des Anbieters), steht in `fehlt`.
// Fynn, 03.11.2026: „bei bald verfügbar sollen nur geräte hin, die wirklich
// noch gar nicht verbunden werden können“. Vom 29.10. bis dahin hiess
// verfuegbar „ein echtes Konto hat geliefert“ — damit standen Wahoo, Google
// Health, Zwift und MyWhoosh unter Bald, obwohl jeder Athlet sie haette
// verbinden koennen, und Intervals.icu brauchte eine benannte Ausnahme.
// „Gebaut“, „gegen die Doku geprueft“ oder „Beta“ sind keine Stufe. Was ein
// Athlet oder Besucher liest, sagt verfuegbar oder bald.
//
// Die Schluessel in Vercel sind „sensitive“: lesbar sind nur ihre NAMEN
// (Vercel-MCP, filter_project_envs). Ob eine Anmeldung durchgeht, zeigt eine
// Verbindung in der Produktion (connections, nur lesend) oder eine Probe ohne
// Zugangsdaten gegen die Adressen des Anbieters (Zwift und MyWhoosh am 03.11.).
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
// {{geraete_bald}}, die Zahl auf der Startseite). Der Launch-Film zeigt eine
// Auswahl der verfuegbaren Namen EINGEBRANNT — rutscht einer davon auf bald,
// muss er neu gerendert werden (site/tests/film); kommt einer dazu, nicht.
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
   * geliefert hat — null heisst nie. Seit dem 03.11.2026 kein Kriterium fuer
   * den Stand, nur Wissen fuer den Betreiber.
   */
  geliefert: string | null;
  /**
   * Nur bei "bald": was fehlt, damit ein Athlet verbinden kann — etwas, das
   * nur der Betreiber oder der Anbieter beheben kann. Ist es behoben, steht
   * das Geraet unter verfuegbar (tests/geraeteStand).
   */
  fehlt?: string;
  /** Warum der Stand stimmt, mit Datum. Nur fuer den Betreiber, nie im Browser. */
  beleg: string;
};

export const GERAETE: readonly Geraet[] = [
  {
    name: "Garmin",
    stand: "verfuegbar",
    anbieter: ["garmin"],
    geliefert: "23.12.2026",
    beleg: "23.12.2026: Schlaf und Tageswerte kommen bei einem echten Athleten über Garmins eigene Schnittstelle an (Produktion, nur lesend nachgesehen).",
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
    name: "Wahoo",
    stand: "verfuegbar",
    anbieter: ["wahoo"],
    geliefert: null,
    beleg:
      "03.11.2026: WAHOO_CLIENT_ID/SECRET und WAHOO_WEBHOOK_TOKEN in Vercel (Produktion, seit 07.09.); das Testkonto des Betreibers war verbunden, der Push lief. Ein echtes Training kam nie an (nur die Echos des eigenen Pushs). Ob Wahoo die App für die Produktion freigegeben hat, ist nicht belegt — eine Sandbox-App hat 250 Abrufe am Tag für alle zusammen.",
  },
  {
    name: "Google Health (Fitbit, Pixel Watch)",
    stand: "verfuegbar",
    anbieter: ["google_health"],
    geliefert: null,
    beleg:
      "03.11.2026: GOOGLE_HEALTH_CLIENT_ID/SECRET in Vercel (Produktion, seit 21.09.); das Testkonto war vom 21.09. bis 23.10. verbunden, die Erneuerung lief. Daten kamen keine, weil das Konto keine Fitbit hat (ACCOUNT_NOT_LINKED).",
  },
  {
    name: "Zwift",
    stand: "verfuegbar",
    anbieter: ["zwift"],
    geliefert: null,
    beleg:
      "03.11.2026: braucht keine Schlüssel, der Athlet meldet sich an. Ohne Zugangsdaten geprobt: Zwifts Anmeldung nimmt den Client „Zwift Game Client“ und das Passwort-Verfahren an (ein erfundener Client: invalid_client), der Datenhost antwortet mit 401. Nie mit einem echten Konto gelaufen.",
  },
  {
    name: "MyWhoosh",
    stand: "verfuegbar",
    anbieter: ["mywhoosh"],
    geliefert: null,
    beleg:
      "03.11.2026: braucht keine Schlüssel, der Athlet meldet sich an. Ohne Zugangsdaten geprobt: die Einheiten liegen unter /v2/rider/profile/activities (401 ohne Token); der alte Pfad /v2/rider/activities gab 404 und ist ersetzt. Nie mit einem echten Konto gelaufen.",
  },
  // Strava steht seit dem 23.12.2026 hinter den Uhren, nicht mehr an zweiter
  // Stelle: ohne Stravas Review gibt es zehn Plaetze fuer die ganze App
  // (lib/stravaKapazitaet.ts), und sie sind vergeben. Die Website nennt es
  // „begrenzte Plaetze“ (site/content/geraete.md); werden es mehr, dort nachziehen.
  // Strava dient nur der Anzeige beim Athleten, der Coach sieht nichts (lib/stravaGrenze.ts).
  {
    name: "Strava",
    stand: "verfuegbar",
    anbieter: ["strava"],
    geliefert: "23.12.2026",
    beleg:
      "23.12.2026: liefert bei echten Athleten jeden Tag, neue Aktivitäten per Push. Alle zehn Plätze sind belegt, Strava hat mehr am 10.12. und am 23.12. abgelehnt: neu verbinden geht nur, wenn einer frei wird.",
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
    beleg:
      "03.11.2026: braucht keine Schlüssel des Betreibers, der Athlet erzeugt seinen API-Schlüssel selbst. Noch nie mit einem echten Konto gelaufen (keine Verbindung, kein Push). Bis zum 03.11. die benannte Ausnahme der alten Regel.",
  },
  {
    name: "WHOOP",
    stand: "bald",
    anbieter: ["whoop"],
    geliefert: null,
    fehlt: "Schlüssel: WHOOP_CLIENT_ID/SECRET fehlen in Vercel.",
    beleg: "03.11.2026: keine WHOOP-Schlüssel in Vercel (nur die Namen nachgesehen), nie verbunden.",
  },
  {
    name: "Oura",
    stand: "bald",
    anbieter: ["oura"],
    geliefert: null,
    fehlt: "Schlüssel: OURA_CLIENT_ID/SECRET fehlen in Vercel.",
    beleg: "03.11.2026: keine Oura-Schlüssel in Vercel (nur die Namen nachgesehen), nie verbunden.",
  },
  {
    name: "COROS",
    stand: "bald",
    anbieter: ["coros"],
    geliefert: null,
    fehlt: "Freigabe von COROS: der Partnerantrag ist offen, ohne ihn gibt es keine Schlüssel.",
    beleg: "03.11.2026: Partnerantrag offen, keine COROS-Schlüssel in Vercel, nie verbunden.",
  },
  {
    name: "Suunto",
    stand: "bald",
    anbieter: ["suunto"],
    geliefert: null,
    fehlt: "Freigabe von Suunto: Partnerprogramm, ohne sie gibt es keine Schlüssel.",
    beleg: "03.11.2026: keine Suunto-Schlüssel in Vercel, nie verbunden.",
  },
  {
    // Die Sync-App auf Android: sie liest Health Connect, also alles, was
    // Samsung Health, Zepp (Amazfit), Mi Fitness & Co. auf dem Telefon
    // ablegen. Bewusst OHNE Klammer: deren Namen waeren Suchworte
    // (suchworte()), und Samsung, Zepp und Xiaomi lassen sich ueber Google
    // Health schon heute verbinden — sie galten sonst ueberall als bald.
    name: "Health Connect",
    stand: "bald",
    anbieter: ["health_connect"],
    geliefert: null,
    fehlt: "Die Android-App: noch kein Build verteilt (SYNC_APP_ANDROID_URL fehlt), ohne sie lässt sich nichts koppeln.",
    beleg: "31.10.2026: Sync-App für Android (Health Connect) und Empfänger gebaut; kein Android-Build, nie mit einem echten Konto geliefert.",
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
 *   offene         — der Verbinden-Knopf fuer jeden: verfuegbar und mit
 *                    Schluesseln. Eine angefangene Einrichtung bleibt hier,
 *                    damit sie sich abschliessen oder trennen laesst.
 *   bald           — laesst sich noch nicht verbinden. Der Athlet liest Name
 *                    und Beschreibung, der Betreiber dazu den Beleg und —
 *                    falls hier Schluessel gesetzt sind — den Weg zum Testen.
 *   ohneSchluessel — verfuegbar, aber hier ohne Schluessel: kein "bald",
 *                    sondern ein Betriebsfehler. Nur der Betreiber sieht ihn.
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
// gar nicht nannte. Seither nennt die Website jedes Geraet, entweder als
// verbindbar oder in der Zeile "Bald" — ein Wortverbot sperrte genau diese
// Zeile. Gesperrt ist die Aussage, nicht der Name, und zwar je NENNUNG: ein
// "bald" deckt ein Geraet nur, wenn zwischen beiden nichts den Satz in zwei
// Aussagen teilt. „Suunto verbindest du heute, bald auch WHOOP“ deckt Suunto
// nicht.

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
