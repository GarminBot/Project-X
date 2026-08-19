import { z } from "zod";
import { createSessionToken, findUserByEmail, setSessionCookie, verifyPassword } from "@/lib/auth";
import { LOGIN_REGEL, ipAus, limitZuruecksetzen, pruefeUndZaehle } from "@/lib/rateLimit";

export const runtime = "nodejs";

const LoginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Ungültige E-Mail-Adresse"),
  password: z.string().min(1, "Passwort fehlt"),
});

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    const parsed = LoginSchema.safeParse(body);
    if (!parsed.success) {
      return Response.json({ error: parsed.error.issues[0]?.message ?? "Ungültige Eingabe" }, { status: 400 });
    }
    const { email, password } = parsed.data;

    // ── VOR der Passwortpruefung zaehlen ────────────────────────────────
    //
    // Danach zu zaehlen hiesse: wer die Verbindung abbricht, zaehlt gar nicht
    // mit. Und die Pruefung selbst ist bcrypt(12), also ~250 ms Rechenzeit —
    // die zahlt der Betreiber, nicht der Angreifer.
    //
    // Gezaehlt wird pro E-MAIL und pro IP. Die E-Mail schuetzt ein einzelnes
    // Konto (wer es angreift, muss sie nennen), die IP bremst das Durchgehen
    // vieler Konten von derselben Stelle.
    const ip = ipAus(req);
    const [proKonto, proIp] = await Promise.all([
      pruefeUndZaehle("login", email, LOGIN_REGEL),
      pruefeUndZaehle("login-ip", ip, { ...LOGIN_REGEL, maxVersuche: 20 }),
    ]);
    const gesperrt = !proKonto.erlaubt ? proKonto : !proIp.erlaubt ? proIp : null;
    if (gesperrt) {
      return Response.json(
        {
          error: `Zu viele Fehlversuche. Bitte in ${Math.ceil(gesperrt.sperreSekunden / 60)} Minuten nochmal probieren.`,
        },
        { status: 429, headers: { "retry-after": String(gesperrt.sperreSekunden) } },
      );
    }

    const user = await findUserByEmail(email);
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      return Response.json({ error: "E-Mail oder Passwort ist falsch." }, { status: 401 });
    }
    // Geschafft — der Zaehler faengt wieder bei null an, damit ein paar
    // Vertipper von gestern niemanden morgen aussperren.
    await limitZuruecksetzen("login", email);

    const token = await createSessionToken({ sub: user.id, email: user.email, name: user.name, ver: user.tokenVersion });
    await setSessionCookie(token);

    return Response.json({ ok: true, redirect: "/" });
  } catch (err) {
    console.error("Login fehlgeschlagen:", err);
    return Response.json({ error: "Anmeldung fehlgeschlagen. Bitte später erneut versuchen." }, { status: 500 });
  }
}
