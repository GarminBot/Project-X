// Neues Passwort setzen — die Seite, auf die ein Reset-Link zeigt.
//
// Oeffentlich erreichbar (siehe proxy.ts): wer hier landet, ist per Definition
// NICHT angemeldet. Der Zugang ist das Token in der Adresse, und das gilt eine
// Stunde und genau einmal.
import { RESET_GUELTIG_MINUTEN } from "@/lib/passwordReset";
import PasswortNeuFormular from "@/components/PasswortNeuFormular";
import { Hinweis } from "@/components/dashboard/Bausteine";

export const metadata = { title: "Neues Passwort" };

const knopfPrimaer =
  "inline-flex items-center rounded-full bg-brand px-4 py-2 text-[13px] font-medium text-[color:var(--brand-foreground)] transition-transform duration-150 ease-out hover:opacity-90 active:scale-[0.97] disabled:opacity-60";
const eingabe =
  "w-full rounded-[6px] border border-hairline bg-transparent px-3 py-2 text-[13.5px] text-ink placeholder:text-faint focus:border-ink focus:outline-none";
const textlink = "text-[12.5px] text-muted underline decoration-hairline underline-offset-[3px] hover:text-ink";

export default async function PasswortNeuPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; fehler?: string; ok?: string }>;
}) {
  const { token, fehler, ok } = await searchParams;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center px-5 py-10">
      <p className="text-[12.5px] text-muted">Sniixx · Zugang</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-[28px] font-medium leading-[1.1] tracking-[-0.015em] text-ink">
        {ok ? "Passwort gesetzt" : "Neues Passwort"}
      </h1>

      {ok ? (
        <div className="mt-5 space-y-4">
          <p className="text-[13.5px] leading-relaxed text-muted">Du kannst dich jetzt mit dem neuen Passwort anmelden.</p>
          <a href="/login" className={knopfPrimaer}>
            Zur Anmeldung
          </a>
        </div>
      ) : !token ? (
        <div className="mt-5">
          <Hinweis art="warnung">
            Dieser Adresse fehlt das Token. Öffne den Link so, wie du ihn bekommen hast — vollständig, inklusive allem
            nach dem Fragezeichen.
          </Hinweis>
        </div>
      ) : (
        <div className="mt-5 space-y-5">
          <p className="text-[13.5px] leading-relaxed text-muted">
            Der Link gilt {RESET_GUELTIG_MINUTEN} Minuten und genau einmal. Beim Setzen werden alle bestehenden
            Sitzungen dieses Kontos abgemeldet.
          </p>
          <PasswortNeuFormular
            token={token}
            fehler={fehler}
            knopfKlasse={knopfPrimaer}
            eingabeKlasse={eingabe}
          />
          <p>
            <a href="/login" className={textlink}>
              Zurück zur Anmeldung
            </a>
          </p>
        </div>
      )}
    </main>
  );
}
