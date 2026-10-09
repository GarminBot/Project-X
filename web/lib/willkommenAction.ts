"use server";

// Aus einer OAuth-Anmeldung ein Konto machen — gegen einen Einladungscode.
//
// Die Fortsetzung des Rueckrufs: die Sitzung besteht bereits, aber sie ist
// wertlos, solange keine Zeile in public.users steht. Hier entsteht sie — und
// nur hier. Ein Einladungscode ist seit dem 09.09.2026 nicht mehr noetig; wer
// einen mitbringt, bekommt den Empfehlungsbonus.
import { redirect } from "next/navigation";
import { db } from "@/db";
import { athleteProfiles, users } from "@/db/schema";
import { getCurrentUser } from "./auth";
import { verarbeiteRegistrierung } from "./empfehlungen";
import { gibEinladungZurueck, loeseEinladungEin, merkeEinloeser } from "./invites";
import { ipAus, pruefeUndZaehle, SIGNUP_REGEL } from "./rateLimit";

export type WillkommenState = { fehler?: string };

export async function schliesseRegistrierungAb(
  _prev: WillkommenState,
  formData: FormData,
): Promise<WillkommenState> {
  const user = await getCurrentUser();
  if (!user) {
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

  // Der Code ist seit dem 09.09.2026 OPTIONAL — die Registrierung ist offen,
  // ein Code bringt nur den Empfehlungsbonus. Ein ungueltiger blockiert
  // trotzdem: wer einen eintippt, will den Bonus, und ihn stillschweigend zu
  // verschlucken waere die schlechtere Ueberraschung.
  const code = formData.get("invite")?.toString().trim() ?? "";
  let eingeloest: string | null = null;
  let codeDaten: Awaited<ReturnType<typeof loeseEinladungEin>> = null;
  if (code) {
    codeDaten = await loeseEinladungEin(code);
    if (!codeDaten) {
      return { fehler: "Dieser Einladungscode ist ungültig oder schon benutzt. Du kannst auch ohne Code weitermachen — lass das Feld einfach leer." };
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
    });
    await db.insert(athleteProfiles).values({ userId: user.sub });
    if (eingeloest) await merkeEinloeser(eingeloest, user.sub);
    if (codeDaten) {
      await verarbeiteRegistrierung({
        code: codeDaten.code,
        art: codeDaten.art,
        werberId: codeDaten.createdBy,
        geworbenerId: user.sub,
      });
    }
    // Woher das Konto kam — dieselbe Stelle wie bei der E-Mail-Registrierung
    // (app/api/auth/signup/route.ts). Wirft nie.
    const { herkunftAusCookie, legeHerkunftAn, vergissHerkunftCookie } = await import("./marketing/herkunftRepo");
    await legeHerkunftAn({
      userId: user.sub,
      herkunft: await herkunftAusCookie(),
      selbstauskunft: formData.get("quelle")?.toString(),
      selbstauskunftText: formData.get("quelleText")?.toString(),
      empfohlen: Boolean(codeDaten),
      einwilligung: formData.get("werbung") === "ja",
      userAgent: kopf.get("user-agent"),
    });
    await vergissHerkunftCookie();
  } catch (err) {
    console.error("Konto aus OAuth anlegen fehlgeschlagen:", err);
    if (eingeloest) await gibEinladungZurueck(eingeloest);
    return { fehler: "Das Konto konnte nicht angelegt werden. Bitte später erneut versuchen." };
  }

  redirect("/coach");
}
