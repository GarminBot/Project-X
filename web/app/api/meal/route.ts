import { requireUser, sitzungIstAktuell } from "@/lib/auth";
import { analyzeMealPhoto, type MealAnalysis } from "@/lib/meal";
import { getAthleteProfile } from "@/lib/repo";

export type { MealAnalysis };

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  const user = await requireUser();
  // Widerrufene Sitzung: hier NICHT ueber requireExistingUser, das leitet um.
  // Der NEXT_REDIRECT laeuft durch mitSpur hindurch, der POST landet als 307
  // auf /api/auth/logout, und der Client bekommt {"ok":true} statt eines
  // Streams — also eine leere Antwortblase statt einer Fehlermeldung.
  if (!(await sitzungIstAktuell(user))) {
    return new Response("Sitzung abgelaufen — bitte neu anmelden.", { status: 401 });
  }
  const { image, mediaType } = (await req.json()) as {
    image: string; // base64 ohne data:-Prefix
    mediaType: "image/jpeg" | "image/png" | "image/webp";
  };

  try {
    // Referenzmass fürs Grössenschätzen, falls schon über Telegram
    // kalibriert (siehe lib/meal.ts/lib/telegram.ts) — der Web-Upload fragt
    // selbst nicht danach, profitiert aber mit, wenn es schon gesetzt ist.
    const profile = await getAthleteProfile(user.sub);
    const analysis = await analyzeMealPhoto(user.sub, image, mediaType, {
      calibrationCm: profile.indexFingerCm ?? undefined,
    });
    return Response.json(analysis);
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Analyse fehlgeschlagen" },
      { status: 500 },
    );
  }
}
