// Schritt 2 der Registrierung: Geburtsdatum, Gewicht, Groesse, Geschlecht.
//
// WARUM ALS EIGENER SCHRITT UND NICHT IM SIGNUP-FORMULAR: der Athlet ist hier
// bereits angemeldet (Schritt 1 hat das Konto angelegt und das Cookie gesetzt).
// Bricht er hier ab oder ueberspringt alles, hat er trotzdem ein
// funktionierendes Konto — der Coach fragt die fehlenden Werte spaeter im
// Gespraech nach (update_athlete_settings kennt alle drei Profilfelder,
// log_health_metric das Gewicht).
//
// WARUM UEBERHAUPT HIER STATT NUR IM CHAT: der Kalorienbedarf (Abschnitt 6.5)
// braucht Alter, Groesse, Geschlecht und Gewicht fuer Mifflin-St-Jeor. Fehlt
// eines, rechnet lib/tdee.ts bewusst gar nicht, statt zu raten. Diese vier
// Angaben gleich am Anfang einzusammeln ist der Unterschied zwischen einem
// gerechneten und einem geschaetzten Bedarf ab dem ersten Tag.
//
// ALLE FELDER SIND OPTIONAL. Wer sein Gewicht nicht angeben will, wird nicht
// blockiert.

import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { updateAthleteProfile, upsertHealthMetrics } from "@/lib/repo";
import { todayIsoIn, zeitzoneOderZurich } from "@/lib/time";
import { getAthleteProfile } from "@/lib/repo";

export const runtime = "nodejs";

// Grenzen bewusst weit, aber nicht offen: sie fangen Vertipper und
// Einheiten-Verwechslungen ab (70 statt 170 cm, Pfund statt Kilo), ohne
// jemanden auszuschliessen. Dieselben Werte wie in lib/settingsTool.ts und
// lib/healthMetricTool.ts — bei einer Aenderung dort mitziehen.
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
    const patch: Parameters<typeof updateAthleteProfile>[1] = {};

    if (birthDate) {
      // Plausibilitaet gegen die echte Uhr statt gegen eine feste Jahreszahl.
      const jahr = Number(birthDate.slice(0, 4));
      const heuer = new Date().getUTCFullYear();
      if (jahr < heuer - 100 || jahr > heuer - 10) {
        return Response.json({ error: "Das Geburtsdatum sieht nicht plausibel aus." }, { status: 400 });
      }
      // Datum UND Jahr setzen: birthYear bleibt die Rechengroesse fuer
      // lib/tdee.ts, birthDate haelt fest, was tatsaechlich eingegeben wurde.
      // Siehe den Kommentar an db/schema.ts.
      patch.birthDate = birthDate;
      patch.birthYear = jahr;
    }
    if (heightCm != null) patch.heightCm = heightCm;
    if (sex) patch.sex = sex;

    if (Object.keys(patch).length > 0) await updateAthleteProfile(user.sub, patch);

    // Das Gewicht ist ein Tageswert, kein Profilfeld — es gehoert in dieselbe
    // Zeitreihe, die auch Garmin/WHOOP fuellen, damit ein spaeterer
    // Geraetewert nahtlos daran anschliesst statt eine zweite Wahrheit zu
    // bilden. Quelle "Manuell", damit die feldweise Zusammenfuehrung in
    // getHealthMetrics ihn korrekt behandelt.
    if (weightKg != null) {
      const profile = await getAthleteProfile(user.sub);
      const heute = todayIsoIn(zeitzoneOderZurich(profile?.timezone));
      await upsertHealthMetrics(user.sub, "Manuell", [{ date: heute, weightKg }]);
    }

    return Response.json({ ok: true, redirect: "/coach" });
  } catch (err) {
    console.error("Körperdaten speichern fehlgeschlagen:", err);
    return Response.json({ error: "Speichern fehlgeschlagen. Du kannst es dem Coach auch im Chat sagen." }, { status: 500 });
  }
}
