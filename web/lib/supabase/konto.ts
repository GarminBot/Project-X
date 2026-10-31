// Alle Vorgaenge, die Zugangsdaten oder Sitzungen beruehren — an EINER Stelle.
//
// ── WARUM DAS ZUSAMMENGEHOERT ──────────────────────────────────────────────
// Die Umstellung auf Supabase Auth ist kein Auth-Wechsel, sondern ein Wechsel
// des Ortes, an dem Passwoerter liegen. Vier Pfade arbeiten heute auf
// `public.users.password_hash` bzw. `token_version`. Stellt man nur die
// Anmeldung um und laesst die anderen stehen, laufen sie auseinander — und das
// faellt niemandem auf, weil jede einzelne Oberflaeche weiterhin "erledigt"
// meldet:
//
//   Passwort aendern  -> schriebe public.users, geprueft wuerde auth.users:
//                        das ALTE Passwort gilt weiter, das neue nie.
//   Reset einloesen   -> sperrte genau den nicht aus, um den es geht.
//   Geraete abmelden  -> erhoehte einen Zaehler, den niemand mehr liest.
//   Konto loeschen    -> verlangte ein Passwort, das nicht mehr das Login-
//                        Passwort ist.
//
// Deshalb geht jeder dieser Vorgaenge durch dieses Modul, und jeder haelt
// BEIDE Seiten synchron.
//
// ── public.users TRAEGT KEINE ZUGANGSDATEN MEHR ────────────────────────────
// Waehrend der Umstellung wurden password_hash und token_version parallel
// mitgeschrieben, damit ein revert auf den alten Anmeldeweg folgenlos bleibt.
// Alle vier Konten sind uebertragen (gemessen: die Hashes waren
// byte-identisch), also ist dieser Rueckweg nicht mehr noetig — die Spalten
// verschwinden mit der naechsten Migration.
//
// ── WIDERRUF OHNE PRO-PLAN ─────────────────────────────────────────────────
// `users.token_version` hat bei Supabase kein Gegenstueck, und die
// Ersatzmechanismen des Anbieters (Refresh-Token-Rotation, Session-Timebox)
// gibt es nur im Pro-Plan. Gemessen (scripts/phase2-widerruf.mjs) gilt aber:
//
//   Passwortwechsel ueber die eigene Sitzung  -> andere Geraete fliegen raus
//   Passwortwechsel ueber die Admin-API       -> bestehende Sitzung fliegt raus
//   logout?scope=others                       -> andere weg, eigenes bleibt
//   auth.sessions leeren (Datenbank)          -> alles weg  [Notnagel]
//
// Damit ist der Widerruf abgedeckt. Was bleibt: laeuft NIE ein Passwortwechsel,
// ist ein abgeflossenes Refresh-Token unbegrenzt gueltig — das alte JWT lief
// nach 30 Tagen von selbst ab. Der Unterschied ist im Auftragsdokument
// benannt; das Cookie traegt weiterhin maxAge 30 Tage, was den Normalfall
// (verlorenes Geraet, fremder Browser) abdeckt, aber keinen Angreifer, der den
// Wert kopiert hat.
import { istPasswortFehler } from "../passwortRegeln";
import { supabaseAdmin } from "./admin";
import { verlangeStimmigenZugang } from "./gespalten";
import { supabaseServer } from "./server";

export type KontoErgebnis = { ok: true } | { ok: false; fehler: string };

/** Wie KontoErgebnis, aber der Aufrufer kann den einen Sonderfall erkennen. */
export type AnmeldeErgebnis = { ok: true } | { ok: false; fehler: string; unbestaetigt?: boolean };

/** Ist Supabase Auth ueberhaupt eingerichtet? */
export function supabaseAktiv(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY &&
      process.env.SUPABASE_SECRET_KEY,
  );
}

/**
 * Meldet an und setzt die Sitzungs-Cookies.
 *
 * Die Fehlversuchs-Drossel (lib/rateLimit.ts) bleibt VOR diesem Aufruf stehen:
 * Supabase dokumentiert kein Limit fuer Anmeldeversuche pro Konto, und auf
 * Vercel teilen sich alle Athleten dieselbe ausgehende IP — ein IP-Limit
 * traefe also alle gemeinsam. Ohne die eigene Drossel gaebe es gar keine
 * Decke.
 */
export async function meldeAn(email: string, passwort: string): Promise<AnmeldeErgebnis> {
  const supabase = await supabaseServer();
  const { error } = await supabase.auth.signInWithPassword({ email, password: passwort });
  if (error) {
    // ── DIE EINE AUSNAHME VON DER EINHEITSMELDUNG ───────────────────────
    // `email_not_confirmed` verraet nichts, was der Absender nicht schon
    // weiss: er hat das richtige Passwort eingegeben, sonst kaeme dieser
    // Code gar nicht (gemessen gegen die echte Instanz: falsches Passwort
    // ergibt invalid_credentials, nicht email_not_confirmed). Ohne die
    // Unterscheidung liest jemand mit korrektem Passwort "E-Mail oder
    // Passwort ist falsch" und probiert endlos weiter — der Grund steht
    // ungelesen in seinem Postfach.
    if (error.code === "email_not_confirmed") {
      return { ok: false, fehler: "Bestätige zuerst deine E-Mail-Adresse — der Link ist in deinem Postfach.", unbestaetigt: true };
    }
    // ── DROSSEL UND AUSFALL SIND KEIN FALSCHES PASSWORT (31.10.2026) ────
    // Supabase begrenzt Anmeldungen je IP — und sieht nur Vercels Adressen,
    // also alle Athleten zusammen (Kommentar oben). Nach einem Lauf melden
    // sich viele gleichzeitig an; der 31. bekam bisher "Passwort ist falsch",
    // probierte es neu oder registrierte sich nochmals. Beides verraet nichts
    // ueber das Konto: es haengt an der Last, nicht an der Adresse.
    if (error.status === 429 || error.code === "over_request_rate_limit") {
      return { ok: false, fehler: "Gerade melden sich sehr viele gleichzeitig an — bitte in zwei Minuten nochmal." };
    }
    if (typeof error.status === "number" && error.status >= 500) {
      return { ok: false, fehler: "Die Anmeldung ist gerade nicht erreichbar — bitte gleich nochmal." };
    }
    // Sonst bewusst EINE Meldung fuer alle Faelle: ob eine Adresse ein Konto
    // hat, geht niemanden etwas an, der das Passwort nicht kennt.
    return { ok: false, fehler: "E-Mail oder Passwort ist falsch." };
  }
  return { ok: true };
}

/**
 * Legt ein Konto an — ueber die Admin-API, nicht ueber signUp.
 *
 * Grund: die offene Registrierung ist im Dashboard abgeschaltet. Das ist
 * Absicht, denn der oeffentliche Schluessel liegt im Browser, und
 * `POST /auth/v1/signup` waere damit von ueberall erreichbar — die
 * Einladungsschranke laege dann nicht mehr davor. Ueber die Admin-API kommt
 * ein Konto nur zustande, nachdem unser eigener Code den Einladungscode
 * geprueft hat.
 *
 * ── ZWEI WEGE, UND DER SCHALTER IST DER MAILVERSAND ────────────────────────
 * MIT Mailversand: `generateLink({ type: "signup" })`. Das legt das Konto
 * UNBESTAETIGT an und liefert im selben Aufruf den Bestaetigungs-Token
 * (gemessen gegen die echte Instanz: user.id kommt zurueck, das Konto steht
 * in auth.users, email_confirmed_at ist leer, hashed_token ist 56 Zeichen).
 * `createUser` taugt dafuer nicht: es verschickt beweisbar keine Mail
 * (node_modules/@supabase/auth-js/.../GoTrueAdminApi.js:319) und liefert auch
 * keinen Token — ein Konto mit `email_confirm: false` waere damit tot.
 *
 * OHNE Mailversand: wie bisher `createUser` mit `email_confirm: true`.
 *
 * ── WARUM DIESE VERRIEGELUNG DIE WICHTIGSTE ZEILE DER DATEI IST ────────────
 * Der Dashboard-Schalter "Confirm email" bei Supabase ist bereits AN
 * (gemessen: eine Anmeldung mit unbestaetigter Adresse ergibt
 * `email_not_confirmed`). Er wirkt sofort und unabhaengig von unserem Code.
 * Wuerde hier bedingungslos unbestaetigt angelegt, koennte sich ab dem
 * Deploy NIEMAND mehr registrieren, sobald der Mailversand einmal ausfaellt
 * oder der Schluessel fehlt — ohne Fehlermeldung, die auf die Ursache zeigt.
 * Die Bestaetigungspflicht schaltet sich deshalb erst ein, wenn der Versand
 * nachweislich steht.
 */
export async function legeKontoAn(daten: {
  email: string;
  passwort: string;
  name: string;
}): Promise<{ ok: true; id: string; bestaetigungsToken: string | null } | { ok: false; fehler: string }> {
  // Lokale Datenbank + gehostetes Supabase wuerde hier einen ECHTEN Login
  // anlegen, zu dem es dort keine Zeile gibt (lib/supabase/gespalten.ts).
  verlangeStimmigenZugang();
  const admin = supabaseAdmin();
  const { mailVersandKonfiguriert } = await import("../mail");

  if (mailVersandKonfiguriert()) {
    const { data, error } = await admin.auth.admin.generateLink({
      type: "signup",
      email: daten.email,
      password: daten.passwort,
      options: { data: { name: daten.name } },
    });
    if (error || !data?.user || !data.properties?.hashed_token) {
      console.error("Supabase: Konto anlegen (generateLink) fehlgeschlagen:", error?.message);
      return { ok: false, fehler: sammelMeldung(error?.message) };
    }
    return { ok: true, id: data.user.id, bestaetigungsToken: data.properties.hashed_token };
  }

  const { data, error } = await admin.auth.admin.createUser({
    email: daten.email,
    password: daten.passwort,
    email_confirm: true,
    // Nur der Anzeigename. Aus user_metadata darf NIE eine Berechtigung
    // gelesen werden — der Athlet kann das Feld selbst beschreiben.
    user_metadata: { name: daten.name },
  });
  if (error || !data?.user) {
    console.error("Supabase: Konto anlegen fehlgeschlagen:", error?.message);
    return { ok: false, fehler: sammelMeldung(error?.message) };
  }
  return { ok: true, id: data.user.id, bestaetigungsToken: null };
}

/**
 * Was der Athlet zu sehen bekommt, wenn das Anlegen scheitert.
 *
 * ── WARUM DAS NICHT EINFACH DER SAMMELSATZ BLEIBT ─────────────────────────
 * "Registrierung fehlgeschlagen. Bitte später erneut versuchen." war bis zum
 * 09.09.2026 die Antwort auf JEDEN Fehler von dort — auch auf einen, den der
 * Athlet selbst beheben kann. Der Betreiber hat daraufhin fuenfmal
 * hintereinander vergeblich sein Passwort variiert, weil die Meldung nahelegt,
 * es liege am Passwort. (Tat es nicht: die Instanz prueft Passwoerter gar
 * nicht — gemessen am 09.09.2026, siehe lib/passwortRegeln.ts.)
 *
 * Durchgereicht wird deshalb genau EINE Fehlerfamilie: Beschwerden ueber das
 * PASSWORT. Sie verraten nichts ueber die Adresse. Alles andere — allen voran
 * `email_exists` — bleibt beim Sammelsatz, sonst waere die Registrierung ein
 * Verzeichnis gueltiger Konten.
 */
function sammelMeldung(rohe: string | undefined): string {
  if (istPasswortFehler(rohe)) {
    return `Dieses Passwort wird nicht akzeptiert (${rohe}). Nimm ein längeres oder anderes.`;
  }
  return "Registrierung fehlgeschlagen. Bitte später erneut versuchen.";
}

/**
 * Ist die Adresse dieses Kontos bestaetigt?
 *
 * NUR fuer den einen Fall gedacht, in dem die Registrierung auf eine bereits
 * bekannte Adresse trifft und entscheiden muss, ob das eine Sackgasse ist.
 *
 * Bewusst KEINE gespiegelte Spalte und kein Leser an den Kostenpfaden: ein
 * unbestaetigtes Konto hat keine Sitzung, also keine Einrichtung, also
 * `coachIntroCompleted = false` — und daran haengen die Kostensperren bereits.
 * Die Sitzungsgrenze IST das Gate; ein zweiter Zustand daneben waere die
 * zweite Wahrheit, die dieses Projekt an anderer Stelle teuer bezahlt hat.
 * Und `user_metadata.email_verified` aus dem JWT ist dafuer ausdruecklich
 * unbrauchbar — das Feld kann der Athlet selbst beschreiben (lib/auth.ts).
 */
export async function istAdresseBestaetigt(userId: string): Promise<boolean | null> {
  if (!supabaseAktiv()) return null;
  try {
    const admin = supabaseAdmin();
    const { data, error } = await admin.auth.admin.getUserById(userId);
    if (error || !data?.user) return null;
    return Boolean(data.user.email_confirmed_at);
  } catch (err) {
    // Wie ueberall in dieser Datei: die framework-eigene Bailout-Ausnahme darf
    // nicht im catch haengenbleiben, sonst bricht der Build
    // (tests/supabaseAuth.test.mjs erklaert den Fall).
    const { unstable_rethrow } = await import("next/navigation");
    unstable_rethrow?.(err);
    console.error("Supabase: Bestaetigungsstand nicht lesbar:", err);
    return null;
  }
}

/**
 * Erzeugt einen NEUEN Bestaetigungs-Token fuer ein bestehendes, noch
 * unbestaetigtes Konto.
 *
 * Gemessen: `generateLink({ type: "signup" })` funktioniert fuer ein
 * unbestaetigtes Konto ein zweites Mal und entwertet dabei den vorherigen
 * Token; auf einem BESTAETIGTEN Konto antwortet es mit `email_exists`.
 * Beides ist genau das gewuenschte Verhalten.
 */
export async function neuerBestaetigungsToken(
  email: string,
  passwort: string,
  name: string,
): Promise<string | null> {
  try {
    // generateLink legt den Nutzer an, wenn es ihn nicht gibt — siehe gespalten.ts.
    verlangeStimmigenZugang();
    const admin = supabaseAdmin();
    const { data, error } = await admin.auth.admin.generateLink({
      type: "signup",
      email,
      password: passwort,
      options: { data: { name } },
    });
    if (error || !data?.properties?.hashed_token) return null;
    return data.properties.hashed_token;
  } catch (err) {
    const { unstable_rethrow } = await import("next/navigation");
    unstable_rethrow?.(err);
    console.error("Supabase: neuer Bestaetigungs-Token fehlgeschlagen:", err);
    return null;
  }
}

/**
 * Meldet DIESES Geraet ab — nicht alle.
 *
 * ── WARUM DER BEREICH AUSDRUECKLICH DASTEHT ────────────────────────────────
 * Die Voreinstellung der Bibliothek ist "global" (GoTrueClient:
 * `async signOut(options = { scope: 'global' })`). Ein Klick auf "Abmelden"
 * am Laptop warf damit auch das Handy hinaus — und dort kostet der
 * Wiedereinstieg bei einem Konto mit zweitem Faktor Passwort UND TOTP-Code.
 * Wer sich abmeldet, meint das Geraet vor sich, nicht seinen Zugang ueberall.
 *
 * Das ist KEIN Sicherheitsrueckschritt: die vier Faelle, in denen wirklich
 * ueberall abgemeldet werden muss, laufen nachweislich an dieser Funktion
 * vorbei — Passwortwechsel und "Alle Geraete abmelden" ueber
 * meldeAndereGeraeteAb (scope "others"), Passwort-Reset ueber
 * admin.updateUserById, das Entfernen eines Faktors ueber
 * admin.mfa.deleteFactor und die Kontoloeschung ueber admin.deleteUser.
 * Geprueft am 10.09.2026: meldeAb() hat genau zwei Aufrufer, beide in
 * app/api/auth/logout, beide sind die ausdrueckliche Abmelde-Handlung des
 * Athleten selbst.
 */
export async function meldeAb(): Promise<void> {
  if (!supabaseAktiv()) return;
  try {
    const supabase = await supabaseServer();
    await supabase.auth.signOut({ scope: "local" });
  } catch (err) {
    // Der Aufrufer loescht anschliessend ohnehin die Cookies. Ein Fehler hier
    // darf die Abmeldung nicht verhindern — sonst haengt jemand in einer
    // Sitzung fest, die er gerade beenden wollte.
    console.error("Supabase: signOut fehlgeschlagen:", err);
  }
}

/**
 * Meldet alle ANDEREN Geraete ab, das eigene bleibt angemeldet.
 *
 * Gemessen: `scope: "others"` tut genau das.
 */
export async function meldeAndereGeraeteAb(userId: string): Promise<void> {
  if (supabaseAktiv()) {
    try {
      const supabase = await supabaseServer();
      await supabase.auth.signOut({ scope: "others" });
    } catch (err) {
      console.error("Supabase: signOut(others) fehlgeschlagen:", err);
    }
  }
}

/**
 * Setzt das Passwort eines Kontos ueber die Admin-API.
 *
 * Fuer den Reset-Weg: dort gibt es keine Sitzung des Athleten, ueber die man
 * `updateUser` rufen koennte. Gemessen: dieser Weg meldet bestehende
 * Sitzungen ab — genau das, was ein Reset leisten muss, denn sein Zweck ist
 * ja, jemanden auszusperren.
 */
export async function setzePasswortAlsAdmin(userId: string, neuesPasswort: string): Promise<KontoErgebnis> {
  // Sonst setzt ein lokaler Lauf das Passwort eines echten Kontos.
  verlangeStimmigenZugang();
  if (supabaseAktiv()) {
    const admin = supabaseAdmin();
    const { error } = await admin.auth.admin.updateUserById(userId, { password: neuesPasswort });
    if (error) {
      console.error("Supabase: Passwort setzen fehlgeschlagen:", error.message);
      return { ok: false, fehler: "Das Passwort konnte nicht gesetzt werden. Bitte später erneut versuchen." };
    }
  }
  return { ok: true };
}

/**
 * Wechselt das Passwort ueber die Sitzung des Athleten.
 *
 * Der Aufrufer hat das ALTE Passwort bereits geprueft. Das ist wichtig:
 * Supabase laesst einen Wechsel innerhalb von 24 Stunden nach der Anmeldung
 * ohne erneute Eingabe zu — schwaecher als der heutige Zustand, in dem das
 * alte Passwort IMMER verlangt wird. Wer ein fremdes offenes Geraet erwischt,
 * soll das Konto nicht uebernehmen koennen, ohne das Passwort zu kennen.
 */
export async function wechsleEigenesPasswort(userId: string, neuesPasswort: string): Promise<KontoErgebnis> {
  if (supabaseAktiv()) {
    const supabase = await supabaseServer();
    const { error } = await supabase.auth.updateUser({ password: neuesPasswort });
    if (error) {
      // ── DER RANDFALL, DER SONST DURCHFAELLT ─────────────────────────────
      // Waehrend der Umstellung sind Athleten noch auf dem alten Cookie
      // unterwegs — die haben gar keine Supabase-Sitzung, und `updateUser`
      // scheitert daran. Ohne diesen Ausweich koennten genau sie ihr Passwort
      // nicht mehr aendern, und die Meldung waere ein irrefuehrendes
      // "bitte spaeter erneut versuchen".
      //
      // Der Admin-Weg funktioniert ohne Sitzung. Preis: er meldet ALLE
      // Sitzungen ab, auch die eigene — bei einem Passwortwechsel ist das
      // vertretbar und eher erwuenscht.
      const ersatz = await setzePasswortAlsAdmin(userId, neuesPasswort);
      if (!ersatz.ok) {
        console.error("Supabase: Passwortwechsel fehlgeschlagen:", error.message);
        return { ok: false, fehler: "Das Passwort konnte nicht geändert werden. Bitte später erneut versuchen." };
      }
      return { ok: true };
    }
  }
  return { ok: true };
}

/**
 * Stimmt dieses Passwort fuer das angemeldete Konto?
 *
 * Gebraucht vor unwiderruflichen Schritten (Konto loeschen, Passwortwechsel).
 * Frueher lief das gegen `public.users.password_hash`; seit die Passwoerter
 * bei Supabase liegen, ist der ehrliche Weg, sie dort pruefen zu lassen.
 *
 * ── WARUM DAS DIE SITZUNG NICHT STOERT ────────────────────────────────────
 * Geprueft wird mit einem EIGENEN, sitzungslosen Client: `signInWithPassword`
 * auf dem normalen Server-Client wuerde die Cookies neu schreiben und damit
 * die laufende Sitzung ersetzen — bei einem falschen Passwort saehe der
 * Athlet sich unvermittelt abgemeldet, obwohl er nur einen Tippfehler hatte.
 */
export async function passwortStimmt(email: string, passwort: string): Promise<boolean> {
  if (!supabaseAktiv()) return false;
  const { createClient } = await import("@supabase/supabase-js");
  const { fetchMitFrist } = await import("./fetchMitFrist");
  const pruefer = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL as string,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY as string,
    {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: fetchMitFrist() },
    },
  );
  const { error } = await pruefer.auth.signInWithPassword({ email, password: passwort });
  return !error;
}

/**
 * Wie meldet sich dieses Konto an — mit Passwort, oder nur ueber Google? Und
 * wann zuletzt? Gebraucht vom Loeschen (lib/kontoLoeschen.ts): ein Konto ohne
 * Passwort beweist sich dort ueber eine frische Anmeldung statt ueber ein
 * Passwort, das es nicht hat.
 *
 * null, wenn Supabase nicht eingerichtet ist oder nichts liefert — der
 * Aufrufer faellt dann auf das Passwort zurueck, wie vor dem 24.09.2026.
 */
export async function anmeldeArt(userId: string): Promise<{ mitPasswort: boolean; letzteAnmeldung: Date | null } | null> {
  if (!supabaseAktiv()) return null;
  try {
    const { data, error } = await supabaseAdmin().auth.admin.getUserById(userId);
    if (error || !data?.user) return null;
    const identitaeten = data.user.identities ?? [];
    return {
      // Ein Konto mit E-Mail und Passwort traegt die Identitaet "email" —
      // auch dann, wenn Google spaeter dazugekommen ist.
      mitPasswort: identitaeten.length === 0 || identitaeten.some((i) => i.provider === "email"),
      letzteAnmeldung: data.user.last_sign_in_at ? new Date(data.user.last_sign_in_at) : null,
    };
  } catch (err) {
    // Wie ueberall in dieser Datei: den Prerender-Bailout des Frameworks
    // nicht verschlucken (tests/supabaseAuth.test.mjs), alles andere heisst
    // "unbekannt" und der Aufrufer faellt aufs Passwort zurueck.
    const { unstable_rethrow } = await import("next/navigation");
    unstable_rethrow?.(err);
    return null;
  }
}

/**
 * Loescht das Konto auf BEIDEN Seiten.
 *
 * Wird nur eine Seite geloescht, entsteht eine Leiche:
 *   nur public.users  -> die Person kann sich weiterhin anmelden, bekommt ein
 *                        gueltiges Token und kommt am Proxy vorbei.
 *   nur auth.users    -> Gesundheitsdaten, Chatverlaeufe und verschluesselte
 *                        Geraete-Tokens eines geloeschten Kontos bleiben liegen.
 *
 * Reihenfolge: zuerst Supabase. Faellt danach das Loeschen in unserer
 * Datenbank aus, bleiben zwar Daten liegen — aber niemand kommt mehr an sie
 * heran. Andersherum waere der Rest ein anmeldefaehiges Konto ohne Daten.
 */
export async function loescheKontoUeberall(userId: string): Promise<void> {
  // Der teuerste Fall: ein lokaler Test wuerde den LOGIN eines echten
  // Athleten loeschen, waehrend die Kaskade nur lokale Zeilen trifft.
  verlangeStimmigenZugang();
  // Die Kundennummer ZUERST lesen: nach der Kaskade unten ist die Zeile weg,
  // und ohne sie findet niemand den Stripe-Kunden je wieder.
  const { leseAbo } = await import("../repo");
  const customerId = await leseAbo(userId)
    .then((a) => a?.customerId ?? null)
    .catch(() => null);
  // Die Strava-Freigabe VOR der Kaskade zurueckziehen — danach ist das Token
  // weg, und Strava zaehlte das geloeschte Konto weiter gegen die wenigen
  // Plaetze der Standardstufe (lib/stravaKapazitaet.ts). Best effort: ein
  // Fehler hier darf das Loeschen nie aufhalten.
  try {
    const { getConnection } = await import("../repo");
    if (await getConnection(userId, "strava")) {
      const { frischesToken } = await import("../anbieterZugang");
      const { deauthorizeStrava } = await import("../strava");
      await deauthorizeStrava(await frischesToken(userId, "strava"));
    }
  } catch (err) {
    console.warn("Strava-Freigabe beim Kontoloeschen nicht zurueckgezogen:", err);
  }

  if (supabaseAktiv()) {
    const admin = supabaseAdmin();
    const { error } = await admin.auth.admin.deleteUser(userId);
    // "not found" ist kein Fehler: bei einem Konto aus der Zeit vor der
    // Umstellung gibt es dort schlicht nichts zu loeschen.
    if (error && !/not found|does not exist/i.test(error.message)) {
      throw new Error(`Konto konnte bei Supabase nicht geloescht werden: ${error.message}`);
    }
  }
  const { deleteUserCompletely } = await import("../repo");
  await deleteUserCompletely(userId);

  // ── DRITTE SEITE: STRIPE ────────────────────────────────────────────────
  //
  // Zuletzt und bewusst ohne Wurf. Die zwei Seiten oben MUESSEN gelingen
  // (sonst bleibt ein anmeldefaehiges Konto oder liegen Daten herum); der
  // Stripe-Kunde ist Kontaktdaten ohne Zugang. Scheitert er, ist das Konto
  // trotzdem geloescht und der Grund steht im Log.
  if (customerId) {
    const { loescheStripeKunde } = await import("../stripe");
    await loescheStripeKunde(customerId);
  }
}
