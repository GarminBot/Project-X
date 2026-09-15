import { z } from "zod";
import { findUserByEmail } from "@/lib/auth";
import { LOGIN_REGEL, ipAus, limitZuruecksetzen, pruefeUndZaehle } from "@/lib/rateLimit";
import { meldeAn } from "@/lib/supabase/konto";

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
      // "sperren": faellt die Datenbank aus, wird abgewiesen statt durchgelassen —
      // ein Auth-Zaehler darf nicht genau dann offen sein, wenn er ausfaellt.
      pruefeUndZaehle("login", email, LOGIN_REGEL, "sperren"),
      pruefeUndZaehle("login-ip", ip, { ...LOGIN_REGEL, maxVersuche: 20 }, "sperren"),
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
    if (!user) {
      return Response.json({ error: "E-Mail oder Passwort ist falsch." }, { status: 401 });
    }

    // Die Uebernahme von Bestandskonten ist entfallen: alle Konten sind
    // uebertragen (gemessen, die Hashes waren byte-identisch). Bliebe sie
    // stehen, wuerde sie public.users.password_hash lesen — genau die Spalte,
    // die jetzt verschwindet.
    const ergebnis = await meldeAn(email, password);
    if (!ergebnis.ok) {
      // `unbestaetigt` verraet nichts Zusaetzliches: diesen Zweig erreicht nur,
      // wer das richtige Passwort eingegeben hat (ein falsches ergibt
      // invalid_credentials). Ohne den Hinweis probiert jemand mit korrektem
      // Passwort endlos weiter, waehrend der Grund ungelesen im Postfach steht.
      return Response.json({ error: ergebnis.fehler, unbestaetigt: ergebnis.unbestaetigt ?? false }, { status: 401 });
    }
    await limitZuruecksetzen("login", email);

    // ── ZWEITER FAKTOR ────────────────────────────────────────────────
    // Die Sitzung besteht jetzt, ist aber nur aal1. Hat der Athlet einen
    // bestaetigten Faktor, fehlt noch der Code — der Client zeigt dann den
    // zweiten Schritt statt weiterzuleiten.
    const { fehltDerCode } = await import("@/lib/supabase/mfa");
    if (await fehltDerCode()) {
      return Response.json({ ok: true, mfa: true });
    }
    return Response.json({ ok: true, redirect: "/" });
  } catch (err) {
    console.error("Login fehlgeschlagen:", err);
    return Response.json({ error: "Anmeldung fehlgeschlagen. Bitte später erneut versuchen." }, { status: 500 });
  }
}
