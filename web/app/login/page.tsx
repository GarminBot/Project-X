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
import { mailVersandKonfiguriert } from "@/lib/mail";
import { LoginFormular } from "@/components/LoginFormular";

export const metadata = { title: "Zugang · Sniixx" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ fehler?: string }>;
}) {
  const { fehler } = await searchParams;
  return <LoginFormular mailAktiv={mailVersandKonfiguriert()} fehler={fehler ?? null} />;
}
