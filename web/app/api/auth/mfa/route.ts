// Schritt zwei der Anmeldung: der Code aus der Authenticator-App.
//
// Getrennt von /api/auth/login, weil dazwischen der Athlet tippt. Die Sitzung
// besteht zu diesem Zeitpunkt bereits (aal1) — sie ist aber wertlos, solange
// der Code fehlt: das Gate in requireExistingUser haelt jede Seite zurueck.
//
// Oeffentlich erreichbar (Praefix /api/auth/), weil der Athlet an dieser
// Stelle per Definition noch nicht vollstaendig angemeldet ist.
import { z } from "zod";
import { LOGIN_REGEL, ipAus, pruefeUndZaehle } from "@/lib/rateLimit";
import { pruefeAnmeldeCode } from "@/lib/supabase/mfa";

export const runtime = "nodejs";

const Schema = z.object({ code: z.string().trim().min(1, "Code fehlt").max(12) });

export async function POST(req: Request) {
  try {
    const parsed = Schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return Response.json({ error: parsed.error.issues[0]?.message ?? "Ungültige Eingabe" }, { status: 400 });
    }

    // ── AUCH HIER GEDROSSELT ──────────────────────────────────────────────
    // Ein sechsstelliger Code hat nur eine Million Moeglichkeiten, und er gilt
    // 30 Sekunden. Ohne Drossel waere das Raten ein gangbarer Weg — das
    // Verifikations-Hook von Supabase, das genau davor schuetzt, gibt es erst
    // im Teams-Plan. Gezaehlt wird pro IP, weil an dieser Stelle keine
    // E-Mail-Adresse mehr im Spiel ist.
    const drossel = await pruefeUndZaehle("mfa", ipAus(req), { ...LOGIN_REGEL, maxVersuche: 10 }, "sperren");
    if (!drossel.erlaubt) {
      return Response.json(
        { error: `Zu viele Versuche. Bitte in ${Math.ceil(drossel.sperreSekunden / 60)} Minuten nochmal.` },
        { status: 429, headers: { "retry-after": String(drossel.sperreSekunden) } },
      );
    }

    const erg = await pruefeAnmeldeCode(parsed.data.code);
    // neuAnmelden sagt dem Formular, dass hier kein Code mehr hilft — die
    // Sitzung ist weg. Ohne dieses Signal blieb der Athlet im Code-Feld
    // stehen und tippte einen Code nach dem anderen gegen eine Sitzung, die
    // es nicht mehr gibt.
    if (!erg.ok) return Response.json({ error: erg.fehler, neuAnmelden: erg.neuAnmelden ?? false }, { status: 401 });
    return Response.json({ ok: true, redirect: "/" });
  } catch (err) {
    console.error("MFA-Prüfung fehlgeschlagen:", err);
    return Response.json({ error: "Die Prüfung ist fehlgeschlagen. Bitte später erneut versuchen." }, { status: 500 });
  }
}
