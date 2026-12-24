// Duenne Server-Huelle um das Formular.
//
// ── WARUM DIESE TEILUNG ────────────────────────────────────────────────────
// Das Formular muss wissen, ob der Mailversand eingerichtet ist: davon haengt
// ab, ob "Passwort vergessen" ein Knopf ist oder ein Satz, der auf den
// Betreiber verweist. Ein Knopf, der eine Mail verspricht, die niemand
// verschickt, waere schlimmer als der Satz.
//
// Die Frage beantwortet `mailVersandKonfiguriert()` aus RESEND_API_KEY — einer
// SERVER-Variable. Sie zusaetzlich als NEXT_PUBLIC_* zu spiegeln waere eine
// zweite Wahrheit, die auseinanderlaufen kann (und ein Geheimnis-Name im
// Browser-Bundle). Deshalb liest der Server sie und reicht ein Boolean durch.
//
// ── UND DESHALB LIEST DIESE SEITE AUCH `schritt` ───────────────────────────
// lib/auth.ts leitet eine Sitzung, der nur noch der zweite Faktor fehlt, auf
// "/login?schritt=code" um. Diesen Parameter hat hier lange NIEMAND gelesen —
// gemessen am 10.09.2026: genau ein Treffer im ganzen Repo, die erzeugende
// Zeile selbst. Der Athlet landete damit im vollen Anmeldeformular und tippte
// E-Mail und Passwort neu, obwohl /api/auth/mfa nur den sechsstelligen Code
// braucht und dafuer auf der BESTEHENDEN aal1-Sitzung aufsetzt.
//
// Das war nicht nur laestig, es hat Sitzungen gekostet: jede so erzwungene
// Passwort-Eingabe legt eine NEUE aal1-Sitzung an, und Supabase loescht beim
// naechsten erfolgreichen TOTP-Schritt alle aal1-Sitzungen des Kontos
// (supabase/auth, internal/api/mfa.go: `InvalidateSessionsWithAALLessThan(tx,
// user.ID, models.AAL2.String())`). Wer den Code-Schritt nicht zu Ende geht,
// hinterlaesst also eine Sitzung, die spaeter still verschwindet — beim
// Admin-Konto standen so 11 vollstaendige Anmeldungen in zwei Tagen einer
// einzigen ueberlebenden Sitzung gegenueber.
//
// ── WARUM DIE PRUEFUNG SERVERSEITIG STEHT ──────────────────────────────────
// Ohne sie zeigte die Adresse /login?schritt=code jedem ein Code-Feld, auch
// ohne Sitzung — ein Feld, das nie funktionieren kann. Geprueft wird mit
// `fehltDerCode()` und BEWUSST NICHT mit `mfaLage()`: letzteres ruft
// zusaetzlich listFactors() ueber das Netz, und diese Seite ist oeffentlich
// (jeder Fremde, jeder Crawler). Genau diese Trennung haelt ein Waechter-Test
// in tests/supabaseAuth.test.mjs fest.
//
// Ein Orakel entsteht dabei nicht: die Antwort haengt an der SITZUNG des
// Aufrufers, nicht an einer Adresse. Wer keine hat, sieht das normale
// Formular — unabhaengig davon, welches Konto er meint.
import { cookies } from "next/headers";
import { CODE_COOKIE, normalisiereCookieCode } from "@/lib/codeCookie";
import { aktionscodeLage } from "@/lib/aktionscodes";
import { erlaubtesZiel } from "@/lib/anmeldeZiel";
import { BONUS_TAGE } from "@/lib/empfehlungen";
import { mailVersandKonfiguriert } from "@/lib/mail";
import { fehltDerCode } from "@/lib/supabase/mfa";
import { LoginFormular } from "@/components/LoginFormular";
import { einwilligungsPlattform } from "@/lib/marketing/herkunft";
import { herkunftAusCookie } from "@/lib/marketing/herkunftRepo";

export const metadata = { title: "Zugang" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ fehler?: string; einladung?: string; neu?: string; schritt?: string; weiter?: string | string[] }>;
}) {
  const { fehler, einladung, neu, schritt, weiter } = await searchParams;
  // Kommt aus der Einladungsmail (lib/mail.ts einladungsLink). Ist er da,
  // startet das Formular direkt in der Registrierung mit gefuelltem Feld —
  // niemand soll acht Zeichen aus einer Mail abtippen. Auf Laenge und Form
  // beschnitten, damit aus der Adresszeile kein beliebiger Text ins Feld
  // wandert; geprueft wird der Code ohnehin erst beim Absenden auf dem Server.
  // Ohne Code in der Adresse zaehlt der aus dem Cookie (gesetzt beim Start
  // ueber Google): wer dort abbricht und es per E-Mail versucht, behaelt ihn.
  const codeAusLink = normalisiereCookieCode(einladung || (await cookies()).get(CODE_COOKIE)?.value);
  // Ein Aktionscode im Link (QR-Code eines Flyers, lib/aktionscodes.ts) sagt,
  // wie lange die Probezeit damit dauert — sonst stuende dort „15 Tage extra“
  // (BONUS_TAGE), was nur fuer eine Einladung stimmt.
  const aktion = codeAusLink ? aktionscodeLage(codeAusLink) : null;

  // Nur wenn die Sitzung WIRKLICH bloss den zweiten Schritt vermisst. Sonst
  // saesse jemand vor einem Code-Feld, das seine Anmeldung nicht abschliessen
  // kann — die Sackgasse waere dann nur verschoben.
  const startImCode = schritt === "code" && (await fehltDerCode());

  // Kam jemand ueber eine Anzeige, fragt die Registrierung, ob die Plattform
  // davon erfahren darf (AUFTRAG-MARKETING-AGENTUR.md, Abschnitt 7).
  const werbePlattform = einwilligungsPlattform(await herkunftAusCookie());

  return (
    <LoginFormular
      mailAktiv={mailVersandKonfiguriert()}
      fehler={fehler ?? null}
      einladung={codeAusLink || null}
      aktionsTage={aktion?.gueltig ? aktion.aktion.gesamtTage : null}
      bonusTage={BONUS_TAGE}
      startInRegistrierung={neu === "1"}
      startImCode={startImCode}
      werbePlattform={werbePlattform}
      ziel={erlaubtesZiel(weiter)}
    />
  );
}
