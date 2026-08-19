// Neues Passwort setzen — die Seite, auf die ein Reset-Link zeigt.
//
// Oeffentlich erreichbar (siehe proxy.ts): wer hier landet, ist per Definition
// NICHT angemeldet. Der Zugang ist das Token in der Adresse, und das gilt eine
// Stunde und genau einmal.
import { setzeNeuesPasswortAction } from "@/lib/actions";
import { PASSWORT_MIN_LAENGE, RESET_GUELTIG_MINUTEN } from "@/lib/passwordReset";
import SubmitButton from "@/components/SubmitButton";

export const metadata = { title: "Neues Passwort — AI-Coach" };

export default async function PasswortNeuPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; fehler?: string; ok?: string }>;
}) {
  const { token, fehler, ok } = await searchParams;

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5 py-10">
      <h1 className="text-xl font-semibold">Neues Passwort setzen</h1>

      {ok ? (
        <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
          <p>Passwort gesetzt. Du kannst dich jetzt anmelden.</p>
          <a href="/login" className="mt-2 inline-block font-medium underline">
            Zur Anmeldung
          </a>
        </div>
      ) : !token ? (
        <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
          Dieser Adresse fehlt das Token. Öffne den Link so, wie du ihn bekommen hast — vollständig, inklusive allem
          nach dem Fragezeichen.
        </p>
      ) : (
        <>
          <p className="mt-2 text-sm text-zinc-500">
            Der Link gilt {RESET_GUELTIG_MINUTEN} Minuten und genau einmal. Beim Setzen werden alle bestehenden
            Sitzungen dieses Kontos abgemeldet.
          </p>
          <form action={setzeNeuesPasswortAction} className="mt-4 space-y-3">
            <input type="hidden" name="token" value={token} />
            <input
              name="passwort"
              type="password"
              placeholder={`Neues Passwort (mind. ${PASSWORT_MIN_LAENGE} Zeichen)`}
              required
              minLength={PASSWORT_MIN_LAENGE}
              autoFocus
              className="w-full rounded-xl border border-surface-border bg-surface px-3 py-2 text-sm outline-none focus:border-brand"
            />
            <SubmitButton pendingText="Setze…">Passwort setzen</SubmitButton>
          </form>
          {fehler && (
            <p className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
              {fehler}
            </p>
          )}
        </>
      )}
    </main>
  );
}
