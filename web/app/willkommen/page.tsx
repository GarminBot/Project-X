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
  if (!user || user.quelle !== "supabase") redirect("/login");

  // Wer hier landet, obwohl das Konto laengst existiert (offener Tab, zweiter
  // Anlauf), gehoert nicht auf diese Seite.
  const [vorhanden] = await db.select({ id: users.id }).from(users).where(eq(users.id, user.sub)).limit(1);
  if (vorhanden) redirect("/");

  return (
    <div className="mx-auto max-w-md py-10">
      <h1 className="font-display text-xl font-semibold">Fast geschafft</h1>
      <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
        Angemeldet als <strong>{user.email}</strong>. Diese Instanz ist auf eingeladene Athleten begrenzt — gib deinen
        Code ein, dann geht es zum Coach.
      </p>
      {!einladungNoetig() && (
        <p className="mt-2 text-sm text-zinc-500">Für diese Instanz ist kein Code nötig — einfach bestätigen.</p>
      )}
      <WillkommenForm codeNoetig={einladungNoetig()} />
      <p className="mt-6 text-xs text-zinc-500">
        Kein Code? Dann melde dich beim Betreiber. Solange kein Code vorliegt, entsteht kein Konto — du kannst dich
        später mit demselben Google-Konto erneut anmelden.
      </p>
    </div>
  );
}
