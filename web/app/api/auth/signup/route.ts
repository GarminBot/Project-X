import { z } from "zod";
import { db } from "@/db";
import { athleteProfiles, users } from "@/db/schema";
import { createSessionToken, findUserByEmail, hashPassword, setSessionCookie } from "@/lib/auth";
import { einladungNoetig, gibEinladungZurueck, loeseEinladungEin, merkeEinloeser } from "@/lib/invites";
import { SIGNUP_REGEL, ipAus, pruefeUndZaehle } from "@/lib/rateLimit";
import { legeKontoAn, loescheKontoUeberall, meldeAn, supabaseAktiv } from "@/lib/supabase/konto";

export const runtime = "nodejs";

const SignupSchema = z.object({
  name: z.string().trim().min(1, "Name fehlt").max(100),
  email: z.string().trim().toLowerCase().email("Ungültige E-Mail-Adresse"),
  password: z.string().min(8, "Passwort muss mindestens 8 Zeichen haben").max(200),
  /** Optional im Schema, verlangt wird er unten — nur wenn die Schranke aktiv ist. */
  invite: z.string().trim().max(40).optional(),
});

export async function POST(req: Request) {
  // Ausserhalb des try, damit der catch unten den Code wieder freigeben kann:
  // ein Serverfehler auf unserer Seite darf keine Einladung verbrennen.
  let eingeloest: string | null = null;
  try {
    const body = await req.json().catch(() => null);
    const parsed = SignupSchema.safeParse(body);
    if (!parsed.success) {
      return Response.json({ error: parsed.error.issues[0]?.message ?? "Ungültige Eingabe" }, { status: 400 });
    }
    const { name, email, password, invite } = parsed.data;

    // Drossel VOR allem anderen: sonst laesst sich ueber die Antwortzeit
    // ablesen, welche Adressen ein Konto haben, und ein Skript legt beliebig
    // viele Konten an.
    const drossel = await pruefeUndZaehle("signup", ipAus(req), SIGNUP_REGEL);
    if (!drossel.erlaubt) {
      return Response.json(
        { error: "Zu viele Registrierungen von hier. Bitte spaeter nochmal." },
        { status: 429, headers: { "retry-after": String(drossel.sperreSekunden) } },
      );
    }

    // ── EINLADUNGSCODE ────────────────────────────────────────────────────
    //
    // Eingeloest wird VOR dem Anlegen und atomar: zwei gleichzeitige
    // Registrierungen mit demselben Code duerfen nicht beide durchkommen.
    // Scheitert danach irgendetwas, wird der Code wieder freigegeben — ein
    // Fehler auf unserer Seite darf keine Einladung verbrennen.
    if (einladungNoetig()) {
      if (!invite) {
        return Response.json({ error: "Fuer die Registrierung brauchst du einen Einladungscode." }, { status: 403 });
      }
      if (!(await loeseEinladungEin(invite))) {
        return Response.json({ error: "Dieser Einladungscode ist ungueltig oder schon benutzt." }, { status: 403 });
      }
      eingeloest = invite;
    }

    if (await findUserByEmail(email)) {
      if (eingeloest) await gibEinladungZurueck(eingeloest);
      return Response.json({ error: "Diese E-Mail-Adresse ist bereits registriert." }, { status: 409 });
    }

    const passwordHash = await hashPassword(password);

    // ── DAS KONTO ENTSTEHT BEI SUPABASE ZUERST ──────────────────────────
    //
    // Grund fuer die Reihenfolge: die UUID kommt von dort und wird hier
    // uebernommen, damit beide Seiten dieselbe fuehren. Andersherum muesste
    // man sie vorgeben und haette bei einem Fehlschlag eine Zeile in
    // public.users, zu der es keine Anmeldung gibt.
    //
    // Angelegt wird ueber die Admin-API und nicht ueber signUp: die offene
    // Registrierung ist im Dashboard abgeschaltet, weil der oeffentliche
    // Schluessel im Browser liegt und `POST /auth/v1/signup` sonst von
    // ueberall erreichbar waere — an der Einladungsschranke vorbei.
    let userId: string | null = null;
    if (supabaseAktiv()) {
      const angelegt = await legeKontoAn({ email, passwort: password, name });
      if (!angelegt.ok) {
        if (eingeloest) await gibEinladungZurueck(eingeloest);
        return Response.json({ error: angelegt.fehler }, { status: 500 });
      }
      userId = angelegt.id;
    }

    let user;
    try {
      [user] = await db
        .insert(users)
        .values(userId ? { id: userId, name, email, passwordHash } : { name, email, passwordHash })
        .returning();
      await db.insert(athleteProfiles).values({ userId: user.id });
    } catch (err) {
      // Sonst bliebe ein anmeldefaehiges Konto ohne jede Zuordnung zurueck.
      if (userId) await loescheKontoUeberall(userId).catch(() => {});
      throw err;
    }
    if (eingeloest) await merkeEinloeser(eingeloest, user.id);

    if (userId) {
      await meldeAn(email, password);
    } else {
      const token = await createSessionToken({
        sub: user.id,
        email: user.email,
        name: user.name,
        ver: user.tokenVersion,
      });
      await setSessionCookie(token);
    }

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
    if (eingeloest) await gibEinladungZurueck(eingeloest);
    return Response.json({ error: "Registrierung fehlgeschlagen. Bitte später erneut versuchen." }, { status: 500 });
  }
}
