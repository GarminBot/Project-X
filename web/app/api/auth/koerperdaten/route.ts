// Koerperdaten als JSON-Endpunkt — die aeltere Form von Schritt 2 der
// Einrichtung. Seit AUFTRAG-ONBOARDING.md laeuft der Schritt auf /einrichten
// ueber eine Server-Aktion; die Logik (Pruefung, Profil, Gewicht als
// Tageswert) liegt fuer beide in lib/koerperdaten.ts. Der Endpunkt bleibt
// fuer Clients, die ihn noch kennen.
//
// ALLE FELDER SIND OPTIONAL. Wer sein Gewicht nicht angeben will, wird nicht
// blockiert.

import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { speichereKoerperdaten } from "@/lib/koerperdaten";

export const runtime = "nodejs";

const Schema = z.object({
  birthDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Geburtsdatum bitte als Datum angeben")
    .optional()
    .or(z.literal("")),
  weightKg: z.number().min(25).max(250).optional().nullable(),
  heightCm: z.number().int().min(100).max(250).optional().nullable(),
  sex: z.enum(["m", "w", ""]).optional(),
});

export async function POST(req: Request) {
  // getCurrentUser statt requireUser: letzteres WIRFT bei fehlender Sitzung,
  // was hier ein nackter 500 ohne Text waere. Der Client ruft diesen Endpunkt
  // per fetch auf und zeigt `error` an — er soll erfahren, dass die Sitzung
  // fehlt, statt "Speichern fehlgeschlagen" zu lesen.
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Nicht angemeldet." }, { status: 401 });

  const parsed = Schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? "Ungültige Eingabe" }, { status: 400 });
  }
  const { birthDate, weightKg, heightCm, sex } = parsed.data;

  try {
    const r = await speichereKoerperdaten(user.sub, {
      birthDate: birthDate || null,
      weightKg: weightKg ?? null,
      heightCm: heightCm ?? null,
      sex: sex ?? null,
    });
    if (!r.ok) return Response.json({ error: r.text }, { status: 400 });
    return Response.json({ ok: true, redirect: "/einrichten" });
  } catch (err) {
    console.error("Körperdaten speichern fehlgeschlagen:", err);
    return Response.json({ error: "Speichern fehlgeschlagen. Du kannst es dem Coach auch im Chat sagen." }, { status: 500 });
  }
}
