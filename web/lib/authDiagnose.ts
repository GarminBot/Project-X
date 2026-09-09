// Passt die Anmeldung zur Domain, unter der die App laeuft?
//
// ── WARUM ES DIESE MESSUNG BRAUCHT ─────────────────────────────────────────
// Der Weg durch eine Google-Anmeldung fuehrt ueber drei Stellen, die
// dieselbe Adresse kennen muessen, und zwei davon liegen NICHT in diesem
// Repo: die Site URL des Supabase-Projekts und die Redirect-Allowlist. Passt
// die Site URL nicht zu APP_URL, dann ist der Fehler von aussen unsichtbar —
// Supabase leitet auf seine eigene Einstellung um, dort besteht keine
// Sitzung, und der Athlet landet auf der Startseite. Am 09.09.2026 hat genau
// das ins Leere laufen lassen, ohne eine einzige Fehlermeldung.
//
// ── WIE DIE SITE URL GEMESSEN WIRD ─────────────────────────────────────────
// Sie steht in keiner oeffentlichen Schnittstelle. Aber der Rueckweg verraet
// sie: ruft man ihn OHNE die Parameter auf, die er erwartet, antwortet
// Supabase mit einer Weiterleitung auf genau diese Adresse plus
// ?error=…&error_code=bad_oauth_callback. Der Aufruf schreibt nichts, legt
// nichts an und braucht keinen Schluessel.
//
//   GET <projekt>/auth/v1/callback
//   → 303, Location: <SITE_URL>/?error=invalid_request&error_code=…
//
// ── WAS SICH NICHT MESSEN LAESST ───────────────────────────────────────────
// Die Redirect-Allowlist. Sie wird erst im echten Rueckweg geprueft, mit
// einem gueltigen state — gegengeprueft am 09.09.2026: /authorize reicht auch
// eine offensichtlich fremde Adresse unveraendert durch. Der Befund sagt das
// deshalb ausdruecklich, statt eine Vollstaendigkeit zu behaupten, die er
// nicht hat.
import { publicAppUrl } from "./appUrl";

/** Wie lange auf Supabase gewartet wird. Diagnose darf keine Seite aufhalten. */
const FRIST_MS = 2500;

export type AnmeldeBefund = {
  /** Origin, unter dem die App laeuft (aus APP_URL bzw. Vercel). */
  appUrl: string;
  /** Origin, den das Supabase-Projekt als Site URL fuehrt — null, wenn nicht messbar. */
  siteUrl: string | null;
  /** Passen beide zusammen? Bei null (nicht messbar) ebenfalls null. */
  stimmt: boolean | null;
  /** Klartext fuer die Anzeige. */
  text: string;
  /** Was der Betreiber tun muss, wenn etwas nicht passt. */
  rat: string | null;
};

/**
 * Liest die Site URL des Supabase-Projekts.
 *
 * Gibt null zurueck, wenn Supabase nicht erreichbar ist oder anders antwortet
 * als erwartet — eine Diagnose, die selbst wirft, ist keine.
 */
export async function messeSiteUrl(projektUrl: string): Promise<string | null> {
  try {
    const antwort = await fetch(new URL("/auth/v1/callback", projektUrl), {
      // Ohne "manual" folgt fetch der Weiterleitung, und genau die IST die
      // Antwort — danach waere der Location-Header verloren.
      redirect: "manual",
      signal: AbortSignal.timeout(FRIST_MS),
    });
    const ziel = antwort.headers.get("location");
    if (!ziel) return null;
    return new URL(ziel).origin;
  } catch {
    return null;
  }
}

/** Vergleicht die Anmelde-Einstellungen mit der eigenen Adresse. */
export async function pruefeAnmeldewege(projektUrl: string | null): Promise<AnmeldeBefund> {
  const appUrl = new URL(publicAppUrl()).origin;

  if (!projektUrl) {
    return {
      appUrl,
      siteUrl: null,
      stimmt: null,
      text: "NEXT_PUBLIC_SUPABASE_URL ist nicht gesetzt — die Anmeldung kann gar nicht laufen.",
      rat: "Die Variable in Vercel setzen (Production und Preview).",
    };
  }

  const siteUrl = await messeSiteUrl(projektUrl);

  if (!siteUrl) {
    return {
      appUrl,
      siteUrl: null,
      stimmt: null,
      text: "Die Site URL des Supabase-Projekts liess sich nicht abfragen (keine Antwort oder unerwartetes Format).",
      rat: "Kein Grund zur Sorge, wenn die Anmeldung funktioniert — die Messung selbst ist der unsichere Teil, nicht die Anmeldung.",
    };
  }

  if (siteUrl === appUrl) {
    return {
      appUrl,
      siteUrl,
      stimmt: true,
      text: `Site URL und App-Adresse stimmen überein (${appUrl}).`,
      // Auch im guten Fall bleibt eine Einstellung ungeprueft — das gehoert
      // dazugesagt, sonst liest sich gruen wie "alles geprueft".
      rat: `Nicht messbar bleibt die Redirect-Allowlist: dort muss ${appUrl}/** stehen, sonst fällt Google-Anmeldung trotzdem auf die Site URL zurück.`,
    };
  }

  return {
    appUrl,
    siteUrl,
    stimmt: false,
    text: `Site URL (${siteUrl}) und App-Adresse (${appUrl}) sind verschieden — eine Google-Anmeldung landet auf der falschen Domain und damit ohne Sitzung auf der Startseite.`,
    rat: `In Supabase unter Authentication → URL Configuration die Site URL auf ${appUrl} setzen und ${appUrl}/** in die Redirect URLs aufnehmen.`,
  };
}
