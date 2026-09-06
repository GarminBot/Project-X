// Die Einladungsschranke fuer Anmeldungen ueber Google.
//
// Hierher fuehrt der Rueckruf, wenn zu einer Supabase-Sitzung noch kein Konto
// bei uns gehoert. Die Seite ruft bewusst NICHT requireExistingUser — genau
// das waere hier eine Endlosschleife: es gibt ja noch keine Zeile in
// public.users, und die Funktion wuerde abmelden.
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { einladungNoetig } from "@/lib/invites";
import WillkommenForm from "@/components/WillkommenForm";

export const metadata = { title: "Fast geschafft — AI-Coach" };

export default async function WillkommenPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  // Wer hier landet, obwohl das Konto laengst existiert (offener Tab, zweiter
  // Anlauf), gehoert nicht auf diese Seite.
  const [vorhanden] = await db.select({ id: users.id }).from(users).where(eq(users.id, user.sub)).limit(1);
  if (vorhanden) redirect("/");

  const codeNoetig = einladungNoetig();

  return (
    <div className="mx-auto flex min-h-[70vh] w-full max-w-sm flex-col justify-center">
      <header>
        <p className="text-[12.5px] text-muted">AI-Coach · Zugang</p>
        <h1 className="mt-2 font-[family-name:var(--font-display)] text-[28px] font-medium leading-[1.1] tracking-[-0.015em] text-ink">
          Fast geschafft
        </h1>
        <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
          Angemeldet als <span className="text-ink">{user.email}</span>.{" "}
          {codeNoetig
            ? "Diese Instanz ist auf eingeladene Athleten begrenzt — gib deinen Code ein, dann geht es zur Einrichtung."
            : "Für diese Instanz ist kein Code nötig — einfach bestätigen, dann geht es zur Einrichtung."}
        </p>
      </header>
      <WillkommenForm codeNoetig={codeNoetig} />
      {codeNoetig && (
        <p className="mt-6 border-t border-hairline pt-4 text-[12.5px] leading-relaxed text-faint">
          Kein Code? Dann melde dich beim Betreiber. Solange kein Code vorliegt, entsteht kein Konto — du kannst dich
          später mit demselben Google-Konto erneut anmelden.
        </p>
      )}
    </div>
  );
}
