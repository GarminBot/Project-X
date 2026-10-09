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
import WillkommenForm from "@/components/WillkommenForm";
import { einwilligungsPlattform } from "@/lib/marketing/herkunft";
import { herkunftAusCookie } from "@/lib/marketing/herkunftRepo";

export const metadata = { title: "Fast geschafft" };

export default async function WillkommenPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  // Wer hier landet, obwohl das Konto laengst existiert (offener Tab, zweiter
  // Anlauf), gehoert nicht auf diese Seite.
  const [vorhanden] = await db.select({ id: users.id }).from(users).where(eq(users.id, user.sub)).limit(1);
  if (vorhanden) redirect("/");

  return (
    <div className="mx-auto flex min-h-[70vh] w-full max-w-sm flex-col justify-center">
      <header>
        <p className="text-[12.5px] text-muted">Sniixx · Zugang</p>
        <h1 className="mt-2 font-[family-name:var(--font-display)] text-[28px] font-extrabold leading-[1.04] tracking-[-0.03em] text-ink">
          Fast geschafft
        </h1>
        <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
          Angemeldet als <span className="text-ink">{user.email}</span>.{" "}
          Hast du einen Einladungscode von einem Freund, trag ihn ein — dann bekommst du zusätzliche
          Probetage. Ohne Code geht es genauso weiter.
        </p>
      </header>
      <WillkommenForm codeNoetig={false} werbePlattform={einwilligungsPlattform(await herkunftAusCookie())} />
    </div>
  );
}
