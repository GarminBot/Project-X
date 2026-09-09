// Der Riegel gegen den GESPALTENEN ZUGANG.
//
// ── DIE FALLE, gefunden am 08.09.2026 ──────────────────────────────────────
//
// `web/.env.local` traegt DATABASE_URL=…@localhost und zugleich
// NEXT_PUBLIC_SUPABASE_URL=https://<produktion>.supabase.co. Wer lokal
// entwickelt, arbeitet damit auf ZWEI Haelften, die nicht zusammengehoeren:
// die Profilzeile entsteht in der lokalen Datenbank, der ANMELDEBARE NUTZER
// aber im echten Supabase-Projekt.
//
// Das ist keine Unschoenheit, sondern zwei konkrete Schaeden:
//
//   Anlegen  -> im echten Projekt entsteht ein Login, zu dem es in der
//               Produktions-Datenbank keine Zeile gibt. Genau die Leiche,
//               gegen die loescheKontoUeberall gebaut ist — nur andersherum.
//   Loeschen -> ein lokaler Test loescht den LOGIN EINES ECHTEN ATHLETEN.
//               Die Kaskade trifft die lokale Datenbank, der Nutzer bei
//               Supabase ist danach weg. Nicht rueckholbar.
//   Passwort -> ein lokaler Lauf setzt das Passwort eines echten Kontos.
//
// ── WAS DER RIEGEL TUT, UND WAS NICHT ──────────────────────────────────────
//
// Er sperrt AUSSCHLIESSLICH die schreibenden Admin-Aufrufe. Anmelden, Lesen
// und Sitzungen bleiben moeglich — sonst waere lokales Arbeiten gegen ein
// echtes Konto gar nicht mehr machbar, und der Riegel waere das groessere
// Aergernis als die Falle.
//
// Er greift nur bei der EINEN eindeutigen Konstellation: Datenbank lokal,
// Supabase gehostet. Beides lokal (Supabase-CLI) oder beides gehostet
// (Produktion, Vorschau) ist stimmig und laeuft unveraendert durch.
//
// ── DER NOTAUSGANG ─────────────────────────────────────────────────────────
//
// SUPABASE_ZUGANG_GESPALTEN_OK=1 hebt ihn auf. Bewusst umstaendlich benannt:
// wer das setzt, soll wissen, was er tut, und es nicht aus Versehen in einer
// .env stehen lassen, ohne den Namen zu lesen.

export type GespaltenerZugang = { gespalten: false } | { gespalten: true; grund: string };

/** Die Adressen, unter denen der Supabase-CLI-Stack bzw. eine lokale Datenbank laeuft. */
const LOKALE_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]", "host.docker.internal"]);

/** Ist die Datenbank-Adresse eine lokale? */
function datenbankLokal(url: string): boolean {
  // Der Host steht zwischen "@" und dem folgenden ":" oder "/". Bewusst von
  // Hand und nicht ueber `new URL`: ein Passwort mit "?" oder "#" darin bringt
  // den Parser durcheinander, und in einem Postgres-String ist das erlaubt.
  const nachAt = url.split("@").pop() ?? "";
  const host = nachAt.split(/[:/?]/)[0]?.toLowerCase() ?? "";
  return LOKALE_HOSTS.has(host);
}

/**
 * Zeigt die Supabase-Adresse auf ein FREMDES (nicht-lokales) Projekt?
 *
 * ── WARUM NICHT MEHR "endet auf .supabase.co" ──────────────────────────────
 * Genau das stand hier bis zum 09.09.2026, und es war eine Falle mit
 * Verfallsdatum: sobald das Projekt eine eigene Domain bekommt
 * (Supabase-Add-on, z.B. auth.sniixx.com), passt das Muster nicht mehr — und
 * der Riegel waere STILLSCHWEIGEND aus. Von aussen unveraendert, keine
 * Fehlermeldung, und der naechste lokale Testlauf loescht den Login eines
 * echten Athleten. Ein Schutz, der beim Domainwechsel lautlos abfaellt, ist
 * schlimmer als keiner, weil man sich auf ihn verlaesst.
 *
 * Die Frage ist ohnehin nicht "gehoert das zu Supabase", sondern "liegt das
 * woanders als meine Datenbank". Also wird gefragt, was wirklich zaehlt:
 * alles, was nicht nachweislich lokal ist, ist fremd. Eine Vanity-Subdomain
 * (sniixx.supabase.co) und eine eigene Domain (auth.sniixx.com) fallen damit
 * beide richtig heraus, ohne dass jemand diese Zeile anfassen muss.
 */
function supabaseGehostet(url: string): boolean {
  let host = "";
  try {
    host = new URL(url.trim()).hostname.toLowerCase();
  } catch {
    // Kein lesbarer Wert: keine Aussage. Der Riegel greift dann nicht — dass
    // die Adresse unbrauchbar ist, meldet die Anwendung an anderer Stelle.
    return false;
  }
  return host !== "" && !LOKALE_HOSTS.has(host);
}

/**
 * Gehoeren Datenbank und Supabase zusammen?
 *
 * Liest ohne uebergebene Umgebung woertlich process.env.DATABASE_URL,
 * process.env.NEXT_PUBLIC_SUPABASE_URL und
 * process.env.SUPABASE_ZUGANG_GESPALTEN_OK — die Form, die
 * tests/umgebung.test.mjs gegen die /admin-Liste haelt.
 */
export function pruefeZugang(env?: {
  DATABASE_URL?: string;
  NEXT_PUBLIC_SUPABASE_URL?: string;
  SUPABASE_ZUGANG_GESPALTEN_OK?: string;
}): GespaltenerZugang {
  const e = env ?? {
    DATABASE_URL: process.env.DATABASE_URL,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    SUPABASE_ZUGANG_GESPALTEN_OK: process.env.SUPABASE_ZUGANG_GESPALTEN_OK,
  };
  if (e.SUPABASE_ZUGANG_GESPALTEN_OK === "1") return { gespalten: false };
  const db = e.DATABASE_URL?.trim() ?? "";
  const sb = e.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
  // Fehlt eine der beiden, ist die Anwendung ohnehin nicht lauffaehig —
  // das melden andere Stellen, nicht dieser Riegel.
  if (!db || !sb) return { gespalten: false };
  if (!datenbankLokal(db) || !supabaseGehostet(sb)) return { gespalten: false };
  return {
    gespalten: true,
    grund:
      "Gespaltener Zugang: DATABASE_URL zeigt auf eine LOKALE Datenbank, " +
      "NEXT_PUBLIC_SUPABASE_URL auf das GEHOSTETE Supabase-Projekt. " +
      "Konten anzulegen, zu loeschen oder Passwoerter zu setzen wuerde echte " +
      "Zugaenge treffen, waehrend die Daten lokal bleiben. " +
      "Entweder beide Seiten lokal (supabase start) oder beide auf dieselbe " +
      "Umgebung zeigen lassen — im Ausnahmefall SUPABASE_ZUGANG_GESPALTEN_OK=1.",
  };
}

/** Wirft, wenn die beiden Haelften nicht zusammengehoeren. Vor jedem schreibenden Admin-Aufruf. */
export function verlangeStimmigenZugang(): void {
  const lage = pruefeZugang();
  if (lage.gespalten) throw new Error(lage.grund);
}
