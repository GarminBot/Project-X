import { z } from "zod";
import { createSessionToken, findUserByEmail, setSessionCookie, verifyPassword } from "@/lib/auth";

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

    const user = await findUserByEmail(email);
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      return Response.json({ error: "E-Mail oder Passwort ist falsch." }, { status: 401 });
    }

    const token = await createSessionToken({ sub: user.id, email: user.email, name: user.name });
    await setSessionCookie(token);

    return Response.json({ ok: true, redirect: "/" });
  } catch (err) {
    console.error("Login fehlgeschlagen:", err);
    return Response.json({ error: "Anmeldung fehlgeschlagen. Bitte später erneut versuchen." }, { status: 500 });
  }
}
