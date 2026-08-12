import { z } from "zod";
import { db } from "@/db";
import { athleteProfiles, users } from "@/db/schema";
import { createSessionToken, findUserByEmail, hashPassword, setSessionCookie } from "@/lib/auth";

export const runtime = "nodejs";

const SignupSchema = z.object({
  name: z.string().trim().min(1, "Name fehlt").max(100),
  email: z.string().trim().toLowerCase().email("Ungültige E-Mail-Adresse"),
  password: z.string().min(8, "Passwort muss mindestens 8 Zeichen haben").max(200),
});

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    const parsed = SignupSchema.safeParse(body);
    if (!parsed.success) {
      return Response.json({ error: parsed.error.issues[0]?.message ?? "Ungültige Eingabe" }, { status: 400 });
    }
    const { name, email, password } = parsed.data;

    if (await findUserByEmail(email)) {
      return Response.json({ error: "Diese E-Mail-Adresse ist bereits registriert." }, { status: 409 });
    }

    const passwordHash = await hashPassword(password);
    const [user] = await db.insert(users).values({ name, email, passwordHash }).returning();
    await db.insert(athleteProfiles).values({ userId: user.id });

    const token = await createSessionToken({ sub: user.id, email: user.email, name: user.name });
    await setSessionCookie(token);

    // Der Client bleibt nach dem Anlegen auf /login und zeigt Schritt 2
    // (Koerperdaten) an; von dort geht es nach /coach. Das redirect-Feld ist
    // nur noch der Rueckfall, falls jemand diesen Endpunkt direkt aufruft.
    //
    // Frueher stand hier "/profil" — das war die Ursache dafuer, dass eine
    // Neuregistrierung nie beim Coach landete, obwohl das Kennenlernen
    // laengst im Chat stattfindet.
    return Response.json({ ok: true, redirect: "/coach" });
  } catch (err) {
    // Volle Details landen in den Server-Logs (z.B. Vercel -> Deployment ->
    // Runtime Logs), dem Client geben wir nur eine sichere, generische Meldung.
    console.error("Signup fehlgeschlagen:", err);
    return Response.json({ error: "Registrierung fehlgeschlagen. Bitte später erneut versuchen." }, { status: 500 });
  }
}
