// Preistabelle und Kostenrechnung aus dem `usage`-Feld der API-Antwort.
//
// WARUM EINE EIGENE DATEI: die Preise sind eine Konfiguration, die sich ohne
// Code-Aenderung verschiebt (Einfuehrungspreise laufen aus, Modelle kommen
// dazu). Sie gehoeren an EINE Stelle, sonst driftet die Kostenanzeige auf
// /admin von der Budget-Drosselung ab und beide behaupten etwas anderes.
//
// STAND 08/2026, aus der offiziellen Preisliste:
//   Haiku 4.5  $1 / $5   pro Mio. Tokens (ein/aus)
//   Sonnet 5   $2 / $10  — Dauerpreis, siehe den Kommentar am Eintrag
//
// Der Mechanismus `bis`/`danach` (Preiswechsel mit Ablaufdatum) bleibt im
// Code: waere ein befristeter Preis hart eingetragen, wuerde die App nach dem
// Stichtag dauerhaft zu niedrige Kosten anzeigen und das Budget zu spaet
// greifen — ein stiller Fehler, den niemand bemerkt, bis die Rechnung kommt.

/** Was ein Modell pro EINER Million Tokens kostet. */
export type Preis = {
  /** Frischer, ungecachter Input. */
  ein: number;
  /** Erzeugte Tokens (inkl. Thinking — Denk-Tokens sind Output). */
  aus: number;
  /**
   * Multiplikatoren auf `ein`. Fehlen sie, gelten Anthropics Werte — damit
   * bleibt die Rechnung fuer alle Claude-Modelle unveraendert.
   *
   * Sie gehoeren ans Modell, nicht in globale Konstanten: DeepSeek liest den
   * Cache zu 0.2x statt 0.1x und kennt gar keinen Schreibaufschlag (1.0x statt
   * 1.25x/2.0x). Eine globale Konstante waere fuer einen der beiden Anbieter
   * per Konstruktion falsch.
   */
  cacheLesen?: number;
  cacheSchreiben5m?: number;
  cacheSchreiben1h?: number;
};

type Eintrag = Preis & {
  /** Ab diesem Tag (ISO) gilt `danach` statt der Werte oben. */
  bis?: string;
  danach?: Preis;
};

export const PREISE: Record<string, Eintrag> = {
  "claude-haiku-4-5": { ein: 1.0, aus: 5.0 },
  // KORRIGIERT am 27.08.2026: hier stand der Einfuehrungspreis mit Ablauf
  // 31.08.2026 und danach 3.0/15.0. Die Erhoehung wurde laut mehreren Quellen
  // (cloudzero.com/blog/claude-pricing, Artificial Analysis, beide Aug 2026)
  // GESTRICHEN — $2/$10 ist Dauerpreis; auch Anthropics eigene Preistabelle
  // (Stand 06/2026) fuehrt ihn ohne Befristung. Sollte die Erhoehung doch
  // kommen: `bis`/`danach` wieder eintragen, der Mechanismus ist geblieben.
  "claude-sonnet-5": { ein: 2.0, aus: 10.0 },
  "claude-sonnet-4-6": { ein: 3.0, aus: 15.0 },
  "claude-opus-5": { ein: 5.0, aus: 25.0 },
  "claude-opus-4-8": { ein: 5.0, aus: 25.0 },

  // ── Ueber OpenRouter ─────────────────────────────────────────────────────
  //
  // ACHTUNG, DER PREIS HAENGT AM ANBIETER, NICHT NUR AM MODELL. Flash servieren
  // 28 Anbieter zwischen $0.08 und $0.28 Eingabe. Die Werte hier gelten fuer
  // DeepInfra und sind nur gueltig, solange der Aufruf `provider.only` darauf
  // festnagelt (siehe lib/llm/). Ohne Pinning weiss niemand, was gezahlt wurde.
  //
  // Wichtiger als diese Tabelle ist aber, dass OpenRouter die tatsaechlichen
  // Kosten in `usage.cost` MITLIEFERT — kosten() bevorzugt sie. Gegen zwei
  // echte Aufrufe geprueft: $0.001656 und $0.000379, beide auf die letzte
  // Stelle deckungsgleich mit dieser Tabelle. Sie ist damit der Rueckfall,
  // nicht die Wahrheit.
  "deepseek/deepseek-v4-flash-0731": {
    ein: 0.08,
    aus: 0.18,
    cacheLesen: 0.2, // $0.016 von $0.08
    cacheSchreiben5m: 1.0, // DeepSeek kennt keinen Schreibaufschlag
    cacheSchreiben1h: 1.0,
  },
  // V4.1 Flash (Chat und Proaktives seit 25.10.2026), live bei OpenRouter
  // geprueft (/models/<id>/endpoints, 25.10.): Fireworks "Spot" 0.21/0.84
  // (Cache 0.004), Fireworks und Together 0.30/1.20 (Cache 0.006). Die
  // Tabelle traegt den HOEHEREN Satz — sie ist nur der Rueckfall, wenn
  // `usage.cost` fehlt, und dann lieber zu teuer als zu billig. Im
  // Vergleichstest deckte sich `usage.cost` aller 12 Fireworks-Aufrufe mit
  // dem Spot-Satz.
  "deepseek/deepseek-v4.1-flash-1017": {
    ein: 0.3,
    aus: 1.2,
    cacheLesen: 0.02, // $0.006 von $0.30
    cacheSchreiben5m: 1.0, // DeepSeek kennt keinen Schreibaufschlag
    cacheSchreiben1h: 1.0,
  },
  // KORRIGIERT am 17.08.2026. Hier standen 0.435/0.87 — diesen Preis verlangt
  // KEIN Anbieter. Live bei OpenRouter geprueft (/models/<id>/endpoints):
  // DeepSeek selbst nimmt 0.66/1.98, kann aber KEINE erzwungenen Schemata
  // (`structured_outputs: false`) und faellt deshalb aus lib/llm/modelle.ts
  // heraus. Die vier dort gepinnten Anbieter (Fireworks, Together, Phala,
  // Cloudflare) nehmen einheitlich 1.32/3.96 — das ist der Preis, den wir
  // tatsaechlich zahlen, und der galt hier um Faktor 3 zu niedrig.
  //
  // Folge des alten Werts: der Budget-Waechter (lib/budget.ts) haette bei
  // einer Pro-Wahl zu spaet gedrosselt, und jede Hochrechnung auf /admin war
  // zu guenstig. Wer die Anbieterliste in modelle.ts aendert, aendert HIER mit.
  //
  // ERNEUT LIVE GEPRUEFT am 27.08.2026 (/models/<id>/endpoints): Fireworks,
  // Together und Cloudflare verlangen weiterhin 1.32/3.96 — der Tabellenwert
  // haelt. Phala ist inzwischen auf 1.45/4.36 gedriftet (der teuerste der
  // vier gepinnten). Die Tabelle bleibt beim Wert der Mehrheit: sie ist nur
  // der RUECKFALL, kosten() bevorzugt bei OpenRouter ohnehin `usage.cost`
  // (den tatsaechlich abgerechneten Betrag). Wer diese Zahlen als
  // Entscheidungsgrundlage liest, prueft sie zuerst live nach — Anbieter-
  // preise bewegen sich, wie Phala zeigt.
  "deepseek/deepseek-v4-pro-0813": {
    ein: 1.32,
    aus: 3.96,
    cacheLesen: 0.0333, // $0.044 von $1.32 (Fireworks, der guenstigste Cache-Lesepreis der vier)
    cacheSchreiben5m: 1.0, // DeepSeek kennt keinen Schreibaufschlag
    cacheSchreiben1h: 1.0,
  },
  // GLM-5.3-Flash: die gepinnten Anbieter (Modal, Parasail, Together —
  // lib/llm/modelle.ts; DeepInfra und Cloudflare seit 25.10.2026 raus)
  // verlangen einheitlich 0.15/0.50, live geprueft am 27.08. und 25.10.2026.
  // Die billigeren Endpoints (0.075) koennen kein structured_outputs und
  // stehen deshalb nicht in der Liste.
  //
  // Cache-Multiplikatoren BEWUSST auf 1.0 (= kein Rabatt angenommen): ob
  // OpenRouter fuer GLM implizites Caching weitergibt, ist nicht erhoben.
  // Konservativ heisst hier ZU TEUER geschaetzt, nie zu billig — dieselbe
  // Richtung wie der Notfallsatz unten. `usage.cost` gewinnt ohnehin.
  "z-ai/glm-5.3-flash": {
    ein: 0.15,
    aus: 0.5,
    cacheLesen: 1.0,
    cacheSchreiben5m: 1.0,
    cacheSchreiben1h: 1.0,
  },
  // V4.1 Flash 1214 (die Planung seit dem 20.12.2026). Fireworks fuehrt 1214
  // live (20.12.2026) in mehreren Fassungen von 0.04/0.30 bis 0.38/1.50,
  // Together von 0.06/0.24 bis 0.30/1.20. Abgerechnet wurden in der Messung
  // rund 0.04/0.30 mit Cache-Rabatt (`usage.cost`, 8 Aufrufe). Die Tabelle
  // traegt den HOECHSTEN Satz der beiden Anbieter und keinen Cache-Rabatt —
  // sie ist nur der Rueckfall, wenn `usage.cost` fehlt.
  "deepseek/deepseek-v4.1-flash-1214": {
    ein: 0.38,
    aus: 1.5,
    cacheLesen: 1.0,
    cacheSchreiben5m: 1.0,
    cacheSchreiben1h: 1.0,
  },
  // MiniMax M4 (die Nachricht nach dem Training seit dem 20.12.2026): die
  // gepinnten Anbieter Fireworks und Modal verlangen beide 0.80/3.10, Cache
  // lesen 0.05 (live geprueft 20.12.2026, /models/<id>/endpoints). In der
  // Probe mit 16 echten Nachrichten deckte sich `usage.cost` damit.
  "minimax/minimax-m4": {
    ein: 0.8,
    aus: 3.1,
    cacheLesen: 0.0625, // $0.05 von $0.80
    cacheSchreiben5m: 1.0, // kein Schreibaufschlag ausgewiesen
    cacheSchreiben1h: 1.0,
  },
  // Mistral 5 Flash (das Lesen hochgeladener Dokumente seit dem 20.12.2026):
  // OpenRouter fuehrt zwei Mistral-Endpunkte, 0.08/0.24 und 0.10/0.30 — hier
  // der hoehere. Im Lesetest vom 20.12. traf `usage.cost` genau 0.10/0.30
  // (9'662 + 3'067 Tokens -> 0.0019 $). Kein Cache-Rabatt ausgewiesen.
  "mistralai/mistral-5-flash": {
    ein: 0.1,
    aus: 0.3,
    cacheLesen: 1.0,
    cacheSchreiben5m: 1.0,
    cacheSchreiben1h: 1.0,
  },
  // Die beiden Transkriptions-Modelle (lib/transkription.ts), Preise am
  // Endpunkt google-vertex/eu (live 29.10.2026, die EU-Region kostet bei
  // Vertex 10 % mehr als global). Bis zum 20.10. stand hier Gemini 2.5
  // Flash-Lite — siehe TRANSKRIPTION in lib/llm/modelle.ts.
  //
  // `ein` steht BEWUSST auf dem AUDIO-Satz, nicht auf dem Textsatz: dieser
  // Weg schickt fast nur Audio, und die Tabelle ist der Rueckfall fuer den
  // Fall, dass `usage.cost` einmal fehlt — dann lieber zu teuer als zu
  // billig, dieselbe Richtung wie beim Notfallsatz unten. Probe vom
  // 29.10.: 801 Tokens rein (fast alles Audio), 73 raus, gemeldet $0.000499;
  // mit 0.55/1.65 gerechnet $0.000561.
  "google/gemini-3.1-flash-lite": {
    ein: 0.55,
    aus: 1.65,
    cacheLesen: 0.1, // Cache-Lesen 0.055 statt 0.55 je Mio. (Audio), 0.0275 statt 0.275 (Text)
    cacheSchreiben5m: 1.0,
    cacheSchreiben1h: 1.0,
  },
  // Der Ersatz. Audio und Text kosten hier gleich viel, die Ausgabe mehr.
  "google/gemini-3.5-flash-lite": {
    ein: 0.33,
    aus: 2.75,
    cacheLesen: 0.1, // Cache-Lesen 0.033 statt 0.33 je Mio.
    cacheSchreiben5m: 1.0,
    cacheSchreiben1h: 1.0,
  },
  // Claude ueber OpenRouters Anthropic Skin: identische Listenpreise, aber
  // eigener Schluessel, damit die Auswertung beide Wege auseinanderhalten kann.
  "anthropic/claude-haiku-4.5": { ein: 1.0, aus: 5.0 },
  "anthropic/claude-sonnet-5": { ein: 2.0, aus: 10.0 },
};

/**
 * Unbekanntes Modell: mit dem teuersten bekannten rechnen statt mit 0.
 *
 * Das ist die gefaehrlichste Zeile der Datei. Ein neues Modell OHNE Eintrag
 * oben wird als Opus verbucht — bei DeepSeek waere das Faktor 60 zu teuer, und
 * der Budget-Waechter (lib/budget.ts) drosselt dann sofort auf Haiku, ohne dass
 * jemand versteht, warum. Wer ein Modell ergaenzt, ergaenzt es HIER.
 */
const NOTFALL: Preis = { ein: 5.0, aus: 25.0 };

/**
 * Multiplikatoren auf den Input-Preis.
 *
 * Alle drei stehen so in der offiziellen Doku. Der 1-Stunden-Cache kostet beim
 * SCHREIBEN das Doppelte — das ist der Posten, der in der Messung vom 09.08.
 * den groessten Anteil hatte (13'433 geschriebene Tokens in einem einzigen
 * Wortwechsel), und deshalb der wichtigste Hebel ueberhaupt.
 */
export const CACHE_LESEN = 0.1;
export const CACHE_SCHREIBEN_5MIN = 1.25;
export const CACHE_SCHREIBEN_1H = 2.0;
/** Batch API: halber Preis auf Input UND Output. */
export const BATCH_FAKTOR = 0.5;

export function preisFuer(modell: string, heute = new Date()): Preis {
  const e = PREISE[modell];
  if (!e) return NOTFALL;
  if (e.bis && e.danach && heute.toISOString().slice(0, 10) > e.bis) return e.danach;
  return {
    ein: e.ein,
    aus: e.aus,
    ...(e.cacheLesen !== undefined ? { cacheLesen: e.cacheLesen } : {}),
    ...(e.cacheSchreiben5m !== undefined ? { cacheSchreiben5m: e.cacheSchreiben5m } : {}),
    ...(e.cacheSchreiben1h !== undefined ? { cacheSchreiben1h: e.cacheSchreiben1h } : {}),
  };
}

/** Die Zahlen, die jede Antwort im `usage`-Feld mitliefert. */
export type Verbrauch = {
  ein: number;
  cacheGelesen: number;
  cacheGeschrieben: number;
  aus: number;
  /**
   * Aufschluesselung des Geschriebenen nach Lebensdauer, falls die Antwort sie
   * mitliefert (`usage.cache_creation`). Dann wird EXAKT gerechnet statt eine
   * Frist zu unterstellen — siehe kosten().
   */
  geschrieben5m?: number;
  geschrieben1h?: number;
  /**
   * Denk-Tokens, falls der Anbieter sie getrennt ausweist. Sie sind in `aus`
   * BEREITS ENTHALTEN und werden nur zur Anzeige gefuehrt — doppelt zu
   * verrechnen waere der naheliegendste Fehler an dieser Stelle.
   */
  denken?: number;
  /**
   * Vom Anbieter selbst gemeldete Kosten in US-Dollar (OpenRouter `usage.cost`).
   * Wenn vorhanden, gewinnt sie gegen unsere Preistabelle — siehe kosten().
   */
  gemeldeteKosten?: number;
};

/**
 * Liest das `usage`-Feld — egal ob in Anthropics oder OpenAIs Form.
 *
 * ── DER FALLSTRICK, DER HIER LAUERT ─────────────────────────────────────────
 * Die beiden Formen zaehlen den Cache GEGENSAETZLICH:
 *   Anthropic: `input_tokens` enthaelt die gecachten Tokens NICHT.
 *   OpenAI:    `prompt_tokens` enthaelt sie SEHR WOHL.
 * Wer das uebersieht, verbucht bei OpenRouter jeden gecachten Token zweimal —
 * einmal zum vollen und einmal zum Cache-Preis. An unserem gemessenen Aufruf
 * waeren das 19'968 Tokens zu viel, also das Sechsfache der wahren Kosten.
 * Deshalb wird unten abgezogen. Gegen zwei echte Abrechnungen geprueft.
 *
 * Erkannt wird die Form am Feldnamen, nicht am Modell: derselbe Anbieter kann
 * beide sprechen (OpenRouters Anthropic Skin liefert Anthropics Form).
 */
export function leseVerbrauch(usage: unknown): Verbrauch {
  const u = usage as Record<string, unknown> | null | undefined;
  const z = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

  // ── OpenAI-Form (OpenRouter /chat/completions) ────────────────────────────
  if (u && u.prompt_tokens !== undefined && u.input_tokens === undefined) {
    const pd = u.prompt_tokens_details as Record<string, unknown> | null | undefined;
    const cd = u.completion_tokens_details as Record<string, unknown> | null | undefined;
    const gelesen = z(pd?.cached_tokens);
    const geschrieben = z(pd?.cache_write_tokens);
    // prompt_tokens ist die SUMME — das Gecachte abziehen, sonst doppelt gezaehlt.
    const frisch = Math.max(0, z(u.prompt_tokens) - gelesen - geschrieben);
    const denk = z(cd?.reasoning_tokens);
    return {
      ein: frisch,
      cacheGelesen: gelesen,
      cacheGeschrieben: geschrieben,
      aus: z(u.completion_tokens),
      ...(denk > 0 ? { denken: denk } : {}),
      ...(typeof u.cost === "number" && Number.isFinite(u.cost) ? { gemeldeteKosten: u.cost } : {}),
    };
  }

  // ── Anthropic-Form (unveraendert) ─────────────────────────────────────────
  const cc = u?.cache_creation as Record<string, unknown> | null | undefined;
  const f5 = z(cc?.ephemeral_5m_input_tokens);
  const f1 = z(cc?.ephemeral_1h_input_tokens);
  return {
    ein: z(u?.input_tokens),
    cacheGelesen: z(u?.cache_read_input_tokens),
    cacheGeschrieben: z(u?.cache_creation_input_tokens),
    aus: z(u?.output_tokens),
    ...(f5 + f1 > 0 ? { geschrieben5m: f5, geschrieben1h: f1 } : {}),
  };
}

/**
 * Kosten in US-Dollar.
 *
 * Der Schreib-Aufschlag haengt an der Lebensdauer (5 Min 1.25x, 1 h 2.0x).
 *
 * BEVORZUGT wird die Aufschluesselung aus der Antwort selbst
 * (`usage.cache_creation`). Das ist wichtiger, als es klingt: ein Request kann
 * BEIDE Fristen gleichzeitig enthalten — die proaktiven Pfade tragen einen
 * 1h-Breakpoint auf dem geteilten System-Block (coachSystemBlocks) und
 * teilweise zusaetzlich einen 5-Minuten-Breakpoint auf dem Athletenkontext.
 * Eine einzelne unterstellte Frist ist dort per Konstruktion falsch, egal
 * welche man waehlt.
 *
 * `cacheTtl` bleibt nur der Rueckfall fuer Antworten ohne Aufschluesselung.
 * Er stand hier lange pauschal auf "1h", waehrend die betroffenen Requests
 * `{ type: "ephemeral" }` ohne `ttl` senden (= 5 Minuten) — ueber 7 gemessene
 * Tage lagen die erfassten Kosten dadurch 18 % zu hoch, und der Budget-
 * Waechter drosselte entsprechend zu frueh.
 */
export function kosten(
  modell: string,
  v: Verbrauch,
  opt: { cacheTtl?: "5m" | "1h"; batch?: boolean; heute?: Date } = {},
): number {
  // Meldet der Anbieter die Kosten selbst, gewinnt SEINE Zahl. Sie ist keine
  // Schaetzung, sondern das, was tatsaechlich abgerechnet wurde — und sie
  // bleibt richtig, wenn OpenRouter den Anbieter wechselt oder ein Preis sich
  // aendert, ohne dass jemand die Tabelle oben nachfuehrt.
  if (v.gemeldeteKosten !== undefined) return v.gemeldeteKosten;

  const p = preisFuer(modell, opt.heute);
  const lesen = p.cacheLesen ?? CACHE_LESEN;
  const schreiben5 = p.cacheSchreiben5m ?? CACHE_SCHREIBEN_5MIN;
  const schreiben1 = p.cacheSchreiben1h ?? CACHE_SCHREIBEN_1H;
  const schreibKosten =
    v.geschrieben5m !== undefined || v.geschrieben1h !== undefined
      ? (v.geschrieben5m ?? 0) * p.ein * schreiben5 + (v.geschrieben1h ?? 0) * p.ein * schreiben1
      : v.cacheGeschrieben * p.ein * (opt.cacheTtl === "1h" ? schreiben1 : schreiben5);
  const roh = (v.ein * p.ein + v.cacheGelesen * p.ein * lesen + schreibKosten + v.aus * p.aus) / 1_000_000;
  return opt.batch ? roh * BATCH_FAKTOR : roh;
}

export function formatUsd(betrag: number): string {
  if (betrag >= 1) return `$${betrag.toFixed(2)}`;
  if (betrag >= 0.01) return `$${betrag.toFixed(3)}`;
  return `$${betrag.toFixed(4)}`;
}
