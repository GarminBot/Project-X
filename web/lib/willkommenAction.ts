"use server";

// Aus einer OAuth-Anmeldung ein Konto machen — gegen einen Einladungscode.
//
// Das ist die Fortsetzung der Schranke aus dem Rueckruf: die Sitzung besteht
// bereits, aber sie ist wertlos, solange keine Zeile in public.users steht.
// Hier entsteht sie — und nur hier, und nur mit gueltigem Code.
import { redirect } from "next/navigation";
import { db } from "@/db";
import { athleteProfiles, users } from "@/db/schema";
import { getCurrentUser } from "./auth";
import { einladungNoetig, gibEinladungZurueck, loeseEinladungEin, merkeEinloeser } from "./invites";
import { ipAus, pruefeUndZaehle, SIGNUP_REGEL } from "./rateLimit";

export type WillkommenState = { fehler?: string };

export async function schliesseRegistrierungAb(
  _prev: WillkommenState,
  formData: FormData,
): Promise<WillkommenState> {
  const user = await getCurrentUser();
  if (!user || user.quelle !== "supabase") {
    return { fehler: "Die Anmeldung ist abgelaufen. Bitte melde dich noch einmal an." };
  }

  // Schon ein Konto? Dann gibt es hier nichts zu tun — das passiert, wenn
  // jemand die Seite offen liegen laesst und in einem anderen Tab fertig wird.
  const { eq } = await import("drizzle-orm");
  const [vorhanden] = await db.select({ id: users.id }).from(users).where(eq(users.id, user.sub)).limit(1);
  if (vorhanden) redirect("/");

  // Dieselbe Drossel wie bei der Registrierung mit Passwort: sonst waere der
  // OAuth-Weg die Luecke, durch die sich Codes beliebig oft raten lassen.
  // ipAus braucht ein Request-Objekt; in einer Server Action gibt es keines,
  // deshalb ueber die Kopfzeilen.
  const { headers } = await import("next/headers");
  const kopf = await headers();
  const ip = ipAus(new Request("http://x", { headers: kopf }));
  const drossel = await pruefeUndZaehle("signup", ip, SIGNUP_REGEL);
  if (!drossel.erlaubt) {
    return { fehler: "Zu viele Versuche von hier. Bitte später nochmal." };
  }

  const code = formData.get("invite")?.toString().trim() ?? "";
  let eingeloest: string | null = null;
  if (einladungNoetig()) {
    if (!code) return { fehler: "Für die Registrierung brauchst du einen Einladungscode." };
    if (!(await loeseEinladungEin(code))) {
      return { fehler: "Dieser Einladungscode ist ungültig oder schon benutzt." };
    }
    eingeloest = code;
  }

  try {
    // Die UUID kommt aus der Supabase-Sitzung — beide Seiten fuehren damit
    // dieselbe, genau wie bei der Registrierung mit Passwort.
    await db.insert(users).values({
      id: user.sub,
      email: user.email,
      name: user.name || user.email.split("@")[0],
      // Kein Passwort: dieses Konto meldet sich ueber Google an. Der Platz-
      // halter ist bewusst kein gueltiger bcrypt-Hash, damit er auf dem alten
      // Weg gegen NICHTS passt.
      passwordHash: "oauth:google",
    });
    await db.insert(athleteProfiles).values({ userId: user.sub });
    if (eingeloest) await merkeEinloeser(eingeloest, user.sub);
  } catch (err) {
    console.error("Konto aus OAuth anlegen fehlgeschlagen:", err);
    if (eingeloest) await gibEinladungZurueck(eingeloest);
    return { fehler: "Das Konto konnte nicht angelegt werden. Bitte später erneut versuchen." };
  }

  redirect("/coach");
}
