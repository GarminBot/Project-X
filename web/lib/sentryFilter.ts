// Was ein Fehlerbericht verlassen darf — und was nie.
//
// ── WARUM ES DAS BRAUCHT ───────────────────────────────────────────────────
//
// Heute merkt man einen 500er in Produktion nur, wenn sich ein Athlet
// beschwert; Vercels Logs sind von hier aus nicht einsehbar (AUFTRAG-
// INFRASTRUKTUR.md, Phase 3). Ein Fehlerdienst schliesst das — aber ein
// Fehlerbericht ist ein Datenabfluss an einen Dritten, und diese App traegt
// Gesundheitsdaten (Art. 9 DSGVO): Schlaf, Puls, HRV, Gewicht, Zyklus,
// Ernaehrung, dazu Chat-Inhalte mit dem Coach.
//
// Deshalb wird jedes Ereignis VOR dem Versand hier durchgereicht, rein und
// pruefbar (tests/sentry.test.mjs). Die Regel: Stapelspur, Fehlermeldung,
// Route und Commit duerfen raus. Anfragekoerper, Cookies, Authorization,
// Nutzerdaten ausser einer Kennung, und jedes Feld, dessen Name nach
// Gesundheit klingt, nicht.
//
// Bewusst ohne Import aus @sentry/nextjs: die Funktion soll ohne den
// Dienst laufen und testbar sein, und ein Ereignis ist hier nur ein Objekt.

type Beliebig = Record<string, unknown>;

/**
 * Feldnamen, die auf Gesundheits- oder Chatinhalte deuten. Bewusst grob:
 * lieber ein harmloses Feld zu viel entfernt als ein Zykluswert im
 * Fehlerbericht.
 */
export const SENSIBEL =
  /(hrv|hr\b|puls|pulse|heart|resting|schlaf|sleep|gewicht|weight|zyklus|cycle|menstru|kalorien|calor|carb|protein|fat\b|vo2|glucose|blut|blood|body|health|gesund|symptom|medik|arzt|verletz|injur|chat|message|nachricht|prompt|content|inhalt|transcript|token|secret|password|passwort|cookie|authorization)/i;

const ERSATZ = "[entfernt]";

/** Entfernt sensible Schluessel rekursiv — auf jeder Ebene, in Listen ebenso. */
export function bereinigeWerte(wert: unknown, tiefe = 0): unknown {
  if (tiefe > 6) return ERSATZ;
  if (Array.isArray(wert)) return wert.map((w) => bereinigeWerte(w, tiefe + 1));
  if (wert && typeof wert === "object") {
    const aus: Beliebig = {};
    for (const [k, v] of Object.entries(wert as Beliebig)) {
      aus[k] = SENSIBEL.test(k) ? ERSATZ : bereinigeWerte(v, tiefe + 1);
    }
    return aus;
  }
  return wert;
}

/**
 * Das Ereignis, wie es den Server verlassen darf.
 *
 * Gibt IMMER ein Ereignis zurueck (nie null): der Sinn der Sache ist, dass
 * der Fehler ankommt — nur ohne die Fracht.
 */
export function bereinigeEreignis<T extends object>(ereignis: T): T {
  // Sentrys Ereignistyp hat keine Index-Signatur; hier ist es nur ein Objekt.
  const e: Beliebig = { ...(ereignis as Beliebig) };

  // Anfrage: Route und Methode bleiben, alles Persoenliche geht.
  if (e.request && typeof e.request === "object") {
    const r = { ...(e.request as Beliebig) };
    delete r.data;
    delete r.cookies;
    if (r.headers && typeof r.headers === "object") {
      const h: Beliebig = {};
      for (const [k, v] of Object.entries(r.headers as Beliebig)) {
        if (!SENSIBEL.test(k) && !/^x-forwarded-for$|^x-real-ip$/i.test(k)) h[k] = v;
      }
      r.headers = h;
    }
    // Query-Parameter tragen bei den Cron-Routen das Geheimnis (?secret=)
    // und beim Apple-Health-Ingest das Token — die Adresse ohne Query reicht.
    if (typeof r.url === "string") r.url = r.url.split("?")[0];
    if (typeof r.query_string === "string") delete r.query_string;
    e.request = r;
  }

  // Nutzer: nur die Kennung. Keine Mail, kein Name, keine IP.
  if (e.user && typeof e.user === "object") {
    const id = (e.user as Beliebig).id;
    e.user = id ? { id } : {};
  }

  // Freie Felder: sensible Schluessel raus, Rest bleibt.
  for (const feld of ["extra", "contexts", "tags"]) {
    if (e[feld] && typeof e[feld] === "object") e[feld] = bereinigeWerte(e[feld]);
  }

  // Breadcrumbs (z.B. Konsole, fetch): Daten-Anhaenge sind die haeufigste
  // Stelle, an der ein Anfragekoerper doch noch mitkommt.
  if (Array.isArray(e.breadcrumbs)) {
    e.breadcrumbs = (e.breadcrumbs as Beliebig[]).map((b) => {
      const c = { ...b };
      if (c.data && typeof c.data === "object") c.data = bereinigeWerte(c.data);
      if (typeof c.message === "string" && c.message.length > 200) c.message = c.message.slice(0, 200) + "…";
      return c;
    });
  }

  return e as T;
}
