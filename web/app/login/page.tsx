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
// Dasselbe gilt fuer die Einladungsschranke: ob ein Code verlangt wird,
// steht in COACH_INVITE_REQUIRED, also ebenfalls serverseitig. Ohne das
// durchgereichte Boolean zeigte das Formular das Feld IMMER — und in einem
// offenen Betrieb ist das die schlechteste Variante: ein Fremder sieht ein
// Feld fuer einen Code, den es nicht gibt, und bricht ab, obwohl der Server
// ihn laengst durchlassen wuerde.
import { einladungNoetig } from "@/lib/invites";
import { mailVersandKonfiguriert } from "@/lib/mail";
import { LoginFormular } from "@/components/LoginFormular";

export const metadata = { title: "Zugang · Sniixx" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ fehler?: string; einladung?: string }>;
}) {
  const { fehler, einladung } = await searchParams;
  // Kommt aus der Einladungsmail (lib/mail.ts einladungsLink). Ist er da,
  // startet das Formular direkt in der Registrierung mit gefuelltem Feld —
  // niemand soll acht Zeichen aus einer Mail abtippen. Auf Laenge und Form
  // beschnitten, damit aus der Adresszeile kein beliebiger Text ins Feld
  // wandert; geprueft wird der Code ohnehin erst beim Absenden auf dem Server.
  const codeAusLink = (einladung ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 40);
  return (
    <LoginFormular
      mailAktiv={mailVersandKonfiguriert()}
      fehler={fehler ?? null}
      einladung={codeAusLink || null}
      codeNoetig={einladungNoetig()}
    />
  );
}
