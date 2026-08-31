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
// ── WARUM public.users.password_hash WEITER GESCHRIEBEN WIRD ───────────────
// Nicht aus Bequemlichkeit, sondern als Rueckweg: solange dort ein gueltiger
// Hash steht, ist ein `git revert` auf den alten Anmeldeweg folgenlos. Erst
// Phase 5 gibt diesen Rueckweg auf — und zwar bewusst und mit Abstand.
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
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { hashPassword } from "../passwort";
import { supabaseAdmin } from "./admin";
import { supabaseServer } from "./server";

export type KontoErgebnis = { ok: true } | { ok: false; fehler: string };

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
export async function meldeAn(email: string, passwort: string): Promise<KontoErgebnis> {
  const supabase = await supabaseServer();
  const { error } = await supabase.auth.signInWithPassword({ email, password: passwort });
  if (error) {
    // Bewusst EINE Meldung fuer alle Faelle: ob eine Adresse ein Konto hat,
    // geht niemanden etwas an, der das Passwort nicht kennt.
    return { ok: false, fehler: "E-Mail oder Passwort ist falsch." };
  }
  return { ok: true };
}

/**
 * Meldet an und uebernimmt ein Bestandskonto dabei, falls es noch nicht bei
 * Supabase liegt.
 *
 * ── WARUM DAS BESSER IST ALS EIN STICHTAG ─────────────────────────────────
 * Die Alternative waere, alle Konten an einem Tag in einem Rutsch zu
 * uebertragen. Das hat zwei Nachteile: es gibt einen Zeitpunkt, an dem etwas
 * schiefgehen kann und ALLE betroffen sind, und jeder muss sich danach neu
 * anmelden.
 *
 * Hier wandert stattdessen jeder Athlet bei seiner naechsten Anmeldung von
 * selbst hinueber — mit seiner bestehenden UUID (die 19 Fremdschluessel
 * bleiben unberuehrt) und seinem bestehenden bcrypt-Hash (er merkt nichts).
 * Faellt die Uebernahme fuer einen Athleten aus, bleibt genau der auf dem
 * alten Weg und kommt trotzdem hinein.
 *
 * Der Hash wird UNVERAENDERT weitergereicht, nie das Klartext-Passwort neu
 * gehasht: in Phase 0 gemessen, dass Supabase `$2b$` uebernimmt, ohne neu zu
 * hashen.
 */
export async function meldeAnMitUebernahme(
  email: string,
  passwort: string,
  konto: { id: string; email: string; name: string; passwordHash: string },
): Promise<KontoErgebnis> {
  const erst = await meldeAn(email, passwort);
  if (erst.ok) return erst;

  // Kein Konto bei Supabase? Dann uebernehmen — aber nur, wenn das Passwort
  // gegen unseren Bestand stimmt. Sonst waere das hier ein Weg, die
  // Supabase-Pruefung zu umgehen.
  const { verifyPassword } = await import("../passwort");
  if (!(await verifyPassword(passwort, konto.passwordHash))) {
    return { ok: false, fehler: "E-Mail oder Passwort ist falsch." };
  }

  const admin = supabaseAdmin();
  const { error } = await admin.auth.admin.createUser({
    id: konto.id,
    email: konto.email,
    password_hash: konto.passwordHash,
    email_confirm: true,
    user_metadata: { name: konto.name },
  });
  // Ein bereits vorhandenes Konto ist kein Fehlschlag: dann lag die Ursache
  // des ersten Versuchs woanders (z.B. Passwoerter auseinandergelaufen), und
  // der zweite Anlauf unten klaert das.
  if (error && !/already|exists|registered|duplicate/i.test(error.message)) {
    console.error("Supabase: Uebernahme fehlgeschlagen:", error.message);
    return { ok: false, fehler: "Anmeldung fehlgeschlagen. Bitte später erneut versuchen." };
  }

  const zweit = await meldeAn(email, passwort);
  if (!zweit.ok) {
    console.error(`Supabase: Uebernahme von ${konto.id} lief durch, Anmeldung danach nicht.`);
  }
  return zweit;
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
 * `email_confirm: true`, weil ohne eigenen SMTP keine Bestaetigungsmail
 * ankommt und das Konto sonst mit `email_not_confirmed` unbrauchbar waere
 * (in Phase 0 gemessen). Sobald der Mailversand steht, wird das umgedreht.
 */
export async function legeKontoAn(daten: {
  email: string;
  passwort: string;
  name: string;
}): Promise<{ ok: true; id: string } | { ok: false; fehler: string }> {
  const admin = supabaseAdmin();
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
    return { ok: false, fehler: "Registrierung fehlgeschlagen. Bitte später erneut versuchen." };
  }
  return { ok: true, id: data.user.id };
}

/** Meldet die aktuelle Sitzung ab. */
export async function meldeAb(): Promise<void> {
  if (!supabaseAktiv()) return;
  try {
    const supabase = await supabaseServer();
    await supabase.auth.signOut();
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
 * Gemessen: `scope: "others"` tut genau das. Der frueher dafuer genutzte
 * Zaehler `token_version` wird weiterhin mit erhoeht, solange der alte
 * Anmeldeweg als Rueckfall existiert — sonst blieben Sitzungen aus der Zeit
 * davor gueltig.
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
  await db
    .update(users)
    .set({ tokenVersion: sql`${users.tokenVersion} + 1` })
    .where(eq(users.id, userId));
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
  if (supabaseAktiv()) {
    const admin = supabaseAdmin();
    const { error } = await admin.auth.admin.updateUserById(userId, { password: neuesPasswort });
    if (error) {
      console.error("Supabase: Passwort setzen fehlgeschlagen:", error.message);
      return { ok: false, fehler: "Das Passwort konnte nicht gesetzt werden. Bitte später erneut versuchen." };
    }
  }
  // Der Rueckweg: solange hier ein gueltiger Hash steht, ist ein revert auf
  // den alten Anmeldeweg folgenlos.
  await db
    .update(users)
    .set({ passwordHash: await hashPassword(neuesPasswort), tokenVersion: sql`${users.tokenVersion} + 1` })
    .where(eq(users.id, userId));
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
  await db
    .update(users)
    .set({ passwordHash: await hashPassword(neuesPasswort), tokenVersion: sql`${users.tokenVersion} + 1` })
    .where(eq(users.id, userId));
  return { ok: true };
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
}
