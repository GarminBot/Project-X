// Zweiter Faktor (TOTP) — Einrichtung, Pruefung, Notausgang.
//
// ── WARUM UEBERHAUPT ───────────────────────────────────────────────────────
// Ein Passwort allein schuetzt heute auch das Admin-Konto, und das steuert die
// Engines aller Athleten. TOTP ist bei Supabase kostenlos und in jedem Projekt
// vorhanden; Phone-MFA waere ein kostenpflichtiges Add-on und ist bewusst
// nicht vorgesehen.
//
// ── ES GIBT KEINE WIEDERHERSTELLUNGS-CODES ─────────────────────────────────
// Supabase liefert bewusst keine ("Recovery codes are not supported but users
// can enroll multiple factors, with an upper limit of 10"). Der vorgesehene
// Ersatz ist ein ZWEITER Faktor auf einem anderen Geraet. Das ist kein
// Schoenheitsfehler, sondern die Aussperr-Frage: wer sein Handy verliert und
// nur einen Faktor hat, kommt ohne fremde Hilfe nicht mehr hinein.
//
// Deshalb gibt es hier zwei Auswege, und beide sind Absicht:
//   1. `entferneFaktorAlsAdmin` — der Betreiber kann den Faktor eines
//      Athleten loeschen (laeuft ueber den geheimen Schluessel, den nur er
//      hat). Damit ist ein ausgesperrter Athlet nie ein Deadlock.
//   2. Fuer den Betreiber selbst steht der Weg in DEPLOYMENT.md: derselbe
//      Aufruf per Skript. Ueber sich selbst kann er es nicht in der
//      Oberflaeche tun — dort waere er ja gerade ausgesperrt.
//
// ── WARUM ALLES SERVERSEITIG ───────────────────────────────────────────────
// Die Sitzungs-Cookies sind httpOnly (siehe cookies.ts), ein Browser-Client
// kann sie also nicht lesen. Die gesamte Einrichtung laeuft deshalb ueber
// Server Actions — der QR-Code kommt als fertiges SVG vom Server.
import { supabaseAdmin } from "./admin";
import { supabaseServer } from "./server";

export type MfaLage = {
  /** Hat der Athlet einen bestaetigten Faktor? */
  aktiv: boolean;
  /** Ist die aktuelle Sitzung damit auch schon abgesichert? */
  bestaetigt: boolean;
  /** Fehlt der Sitzung genau dieser Schritt noch? */
  codeNoetig: boolean;
  /** id des bestaetigten Faktors, fuer challenge/verify. */
  faktorId: string | null;
  /** Zahl der bestaetigten Faktoren — ab zwei gibt es einen Ersatz. */
  anzahl: number;
  /**
   * Besteht ueberhaupt eine Sitzung?
   *
   * Ohne dieses Feld ist "keine Sitzung" von "kein Faktor eingerichtet" nicht
   * zu unterscheiden — beide ergaben faktorId = null. Der Athlet las dann
   * "Fuer dieses Konto ist kein zweiter Faktor eingerichtet", waehrend in
   * Wahrheit nur seine Anmeldung abgelaufen war. Kostet nichts: currentLevel
   * ist genau dann null, wenn getSession() keine Sitzung findet
   * (GoTrueClient: "if (!session) return { currentLevel: null, ... }").
   */
  sitzung: boolean;
};

const LEER: MfaLage = { aktiv: false, bestaetigt: false, codeNoetig: false, faktorId: null, anzahl: 0, sitzung: false };

/**
 * Wo steht dieser Athlet?
 *
 * Die Deutung folgt der Tabelle aus der Supabase-Doku:
 *   aal1 / aal1  -> kein Faktor eingerichtet
 *   aal1 / aal2  -> Faktor da, Sitzung noch nicht bestaetigt  (Code noetig)
 *   aal2 / aal2  -> alles gut
 *   aal2 / aal1  -> Faktor wurde entfernt, Token noch alt
 */
export async function mfaLage(): Promise<MfaLage> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return LEER;
  try {
    const supabase = await supabaseServer();
    const { data: stufe } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (!stufe) return LEER;
    const { data: faktoren } = await supabase.auth.mfa.listFactors();
    const bestaetigte = (faktoren?.totp ?? []).filter((f) => f.status === "verified");
    return {
      aktiv: stufe.nextLevel === "aal2",
      bestaetigt: stufe.currentLevel === "aal2",
      codeNoetig: stufe.nextLevel === "aal2" && stufe.currentLevel !== "aal2",
      faktorId: bestaetigte[0]?.id ?? null,
      anzahl: bestaetigte.length,
      sitzung: stufe.currentLevel !== null,
    };
  } catch (err) {
    // Framework-Ausnahmen zuerst durchreichen: supabaseServer() liest
    // cookies(), und beim Vorab-Rendern wirft das einen Bailout, der die Seite
    // als dynamisch markiert. Verschluckt man ihn, bricht der Build ab (so
    // geschehen bei /admin nach der Umstellung).
    const { unstable_rethrow } = await import("next/navigation");
    unstable_rethrow(err);
    // Keine Sitzung, kein Supabase — in beiden Faellen ist nichts zu pruefen.
    return LEER;
  }
}

/**
 * Die billige Variante fuer das Gate auf jeder Seite.
 *
 * ── WARUM GETRENNT ────────────────────────────────────────────────────────
 * `mfaLage()` ruft zusaetzlich `listFactors()`, und das geht ans Netz. Diese
 * Pruefung laeuft dagegen bei JEDEM requireExistingUser — also auf praktisch
 * jedem Seitenaufruf. `getAuthenticatorAssuranceLevel()` liest laut Doku aus
 * der Sitzung und ist "fairly quick (microseconds) and rarely uses the
 * network"; die Faktorenliste braucht das Gate gar nicht, ihm genuegt die
 * Frage "fehlt der Sitzung noch der zweite Schritt?".
 */
export async function fehltDerCode(): Promise<boolean> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return false;
  try {
    const supabase = await supabaseServer();
    const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    return data?.nextLevel === "aal2" && data?.currentLevel !== "aal2";
  } catch (err) {
    const { unstable_rethrow } = await import("next/navigation");
    unstable_rethrow(err);
    return false;
  }
}

/**
 * Beginnt die Einrichtung und liefert QR-Code und Klartext-Geheimnis.
 *
 * Der Faktor ist danach `unverified` und wirkt noch nicht — erst
 * `bestaetigeEinrichtung` macht ihn scharf. Wer die Seite hier verlaesst,
 * hinterlaesst also keinen halb aktiven zweiten Faktor, der ihn aussperrt.
 */
export async function starteEinrichtung(
  name: string,
): Promise<{ ok: true; faktorId: string; qr: string; geheimnis: string } | { ok: false; fehler: string }> {
  const supabase = await supabaseServer();

  // Ein frueher abgebrochener Versuch wuerde sonst als unbestaetigter Faktor
  // liegenbleiben und beim naechsten Anlauf mit "friendly name already
  // exists" scheitern. Aufraeumen ist billiger als eine Fehlermeldung, die
  // niemand deuten kann.
  const { data: vorhanden } = await supabase.auth.mfa.listFactors();
  // .totp fuehrt laut SDK-Typ nur BESTAETIGTE Faktoren; ein abgebrochener
  // Versuch steht ausschliesslich in .all.
  for (const f of vorhanden?.all ?? []) {
    if (f.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: f.id });
  }

  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    friendlyName: name.slice(0, 40) || "AI-Coach",
  });
  if (error || !data) {
    console.error("MFA: enroll fehlgeschlagen:", error?.message);
    return { ok: false, fehler: "Die Einrichtung konnte nicht gestartet werden. Bitte später erneut versuchen." };
  }
  return { ok: true, faktorId: data.id, qr: data.totp.qr_code, geheimnis: data.totp.secret };
}

/**
 * Schliesst die Einrichtung ab — der Code beweist, dass die App wirklich
 * eingerichtet ist. Ohne diesen Schritt bliebe der Faktor unbestaetigt.
 */
export async function bestaetigeEinrichtung(
  faktorId: string,
  code: string,
): Promise<{ ok: true } | { ok: false; fehler: string }> {
  const supabase = await supabaseServer();
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: faktorId, code: code.replace(/\s/g, "") });
  if (error) {
    return { ok: false, fehler: "Der Code stimmt nicht. Achte darauf, dass die Uhrzeit deines Geräts stimmt." };
  }
  return { ok: true };
}

/**
 * Prueft den Code bei der Anmeldung.
 *
 * Ein TOTP-Code gilt 30 Sekunden, Supabase erlaubt ein Intervall Abweichung —
 * eine falsch gestellte Geraeteuhr ist deshalb die haeufigste Ursache fuer
 * "der Code stimmt nicht", und genau das sagt die Meldung.
 */
export async function pruefeAnmeldeCode(
  code: string,
): Promise<{ ok: true } | { ok: false; fehler: string; neuAnmelden?: boolean }> {
  const lage = await mfaLage();
  // ── ZUERST DIE SITZUNG, DANN DER FAKTOR ─────────────────────────────────
  // Beide Faelle ergaben frueher dieselbe Meldung ("kein zweiter Faktor
  // eingerichtet"), obwohl der haeufigere ein ganz anderer ist: die Sitzung
  // ist zwischen dem Anzeigen des Feldes und dem Absenden abgelaufen. Wer
  // dann liest, sein Konto habe gar keinen Faktor, sucht an der falschen
  // Stelle — und der Weg zurueck zur Anmeldung stand nirgends.
  if (!lage.sitzung) {
    return { ok: false, fehler: "Deine Anmeldung ist abgelaufen. Bitte melde dich mit Passwort neu an.", neuAnmelden: true };
  }
  if (!lage.faktorId) return { ok: false, fehler: "Für dieses Konto ist kein zweiter Faktor eingerichtet." };
  const supabase = await supabaseServer();
  const { error } = await supabase.auth.mfa.challengeAndVerify({
    factorId: lage.faktorId,
    code: code.replace(/\s/g, ""),
  });
  if (error) {
    return { ok: false, fehler: "Der Code stimmt nicht. Achte darauf, dass die Uhrzeit deines Geräts stimmt." };
  }
  return { ok: true };
}

/**
 * Entfernt einen eigenen Faktor.
 *
 * Supabase verlangt dafuer aal2 — wer den zweiten Faktor abschalten will, muss
 * ihn also gerade benutzt haben. Das ist richtig so: sonst koennte jemand, der
 * ein offenes Geraet erwischt, den Schutz einfach ausschalten.
 *
 * Danach ist ein `refreshSession` noetig: die Doku weist ausdruecklich darauf
 * hin, dass die Stufe sonst erst nach dem naechsten Auffrischen von aal2 auf
 * aal1 faellt.
 */
export async function entferneEigenenFaktor(faktorId: string): Promise<{ ok: true } | { ok: false; fehler: string }> {
  const supabase = await supabaseServer();
  const { error } = await supabase.auth.mfa.unenroll({ factorId: faktorId });
  if (error) {
    console.error("MFA: unenroll fehlgeschlagen:", error.message);
    return { ok: false, fehler: "Der zweite Faktor konnte nicht entfernt werden." };
  }
  await supabase.auth.refreshSession();
  return { ok: true };
}

/**
 * Der Notausgang: der Betreiber entfernt den Faktor eines Athleten.
 *
 * Ohne diesen Weg waere ein verlorenes Handy das Ende des Kontos — es gibt
 * keine Wiederherstellungs-Codes. Laeuft ueber den geheimen Schluessel, den
 * nur der Betreiber hat.
 *
 * Nebenwirkung laut Doku, und sie ist erwuenscht: "This will log the user out
 * of all active sessions if the deleted factor was verified."
 */
export async function entferneFaktorAlsAdmin(userId: string): Promise<{ ok: true; entfernt: number } | { ok: false; fehler: string }> {
  const admin = supabaseAdmin();
  const { data, error } = await admin.auth.admin.mfa.listFactors({ userId });
  if (error) {
    console.error("MFA: listFactors (admin) fehlgeschlagen:", error.message);
    return { ok: false, fehler: "Die Faktoren konnten nicht gelesen werden." };
  }
  let entfernt = 0;
  for (const f of data?.factors ?? []) {
    const { error: weg } = await admin.auth.admin.mfa.deleteFactor({ id: f.id, userId });
    if (weg) {
      console.error("MFA: deleteFactor fehlgeschlagen:", weg.message);
      return { ok: false, fehler: `Faktor ${f.id} konnte nicht entfernt werden.` };
    }
    entfernt++;
  }
  return { ok: true, entfernt };
}
