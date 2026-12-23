import { getCurrentUser, sitzungIstAktuell } from "@/lib/auth";
import { MEAL_REGEL, pruefeUndZaehle, retryAfter, sperrText } from "@/lib/rateLimit";

/**
 * 4 MB Bild (als Base64 rund 5.5 MB Text) — dieselbe Grenze wie die Anhaenge
 * im Chat. Der Client verkleinert vorher auf 1568 px (FotoErfassung.tsx); die
 * Pruefung hier gilt fuer jeden, der die Route ohne den Client aufruft. Bis
 * zum 15.09.2026 wurde die Groesse serverseitig nicht angesehen: ein 12-MP-
 * Handyfoto ging als 6-8 MB Base64 an das Bildmodell.
 */
const MAX_BILD_BYTES = 4 * 1024 * 1024;
const BILD_TYPEN = new Set(["image/jpeg", "image/png", "image/webp"]);
import { analyzeMealPhoto, type MealAnalysis } from "@/lib/meal";
import { getAthleteProfile } from "@/lib/repo";

export type { MealAnalysis };

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  // 401 statt 500: requireUser() wirft ohne Sitzung — ein abgelaufener Tab
  // landete damit als Serverfehler im Log statt als "bitte neu anmelden".
  const user = await getCurrentUser();
  if (!user) return new Response("Nicht angemeldet — bitte neu anmelden.", { status: 401 });
  // Widerrufene Sitzung: hier NICHT ueber requireExistingUser, das leitet um.
  // Der NEXT_REDIRECT laeuft durch mitSpur hindurch, der POST landet als 307
  // auf /api/auth/logout, und der Client bekommt {"ok":true} statt eines
  // Streams — also eine leere Antwortblase statt einer Fehlermeldung.
  if (!(await sitzungIstAktuell(user))) {
    return new Response("Sitzung abgelaufen — bitte neu anmelden.", { status: 401 });
  }
  // Vor req.json(): ein gesperrter Aufruf soll nicht erst das Bild einlesen.
  // Enger als der Chat (MEAL_REGEL) — Bildverstehen ist der teuerste Einzelaufruf.
  const drossel = await pruefeUndZaehle("meal", user.sub, MEAL_REGEL);
  if (!drossel.erlaubt) {
    return Response.json({ error: sperrText(drossel.sperreSekunden) }, { status: 429, headers: retryAfter(drossel.sperreSekunden) });
  }
  let body: { image?: unknown; mediaType?: unknown };
  try {
    body = (await req.json()) as { image?: unknown; mediaType?: unknown };
  } catch {
    return Response.json({ error: "Ungültige Anfrage." }, { status: 400 });
  }
  const image = typeof body.image === "string" ? body.image : "";
  const mediaType = typeof body.mediaType === "string" ? body.mediaType : "";
  if (!image || !BILD_TYPEN.has(mediaType)) {
    return Response.json({ error: "Bitte ein Foto als JPG, PNG oder WebP schicken." }, { status: 400 });
  }
  if ((image.length * 3) / 4 > MAX_BILD_BYTES) {
    return Response.json({ error: "Das Foto ist zu gross (max. 4 MB). Bitte ein kleineres Bild wählen." }, { status: 413 });
  }

  try {
    // Referenzmass fürs Grössenschätzen, falls schon über Telegram
    // kalibriert (siehe lib/meal.ts/lib/telegram.ts) — der Web-Upload fragt
    // selbst nicht danach, profitiert aber mit, wenn es schon gesetzt ist.
    const profile = await getAthleteProfile(user.sub);
    const analysis = await analyzeMealPhoto(user.sub, image, mediaType as "image/jpeg" | "image/png" | "image/webp", {
      calibrationCm: profile.indexFingerCm ?? undefined,
    });
    return Response.json(analysis);
  } catch (err) {
    // Nie die rohe Meldung: sie nennt das Modell und Statuscodes (R-154, 23.12.2026).
    console.error("Mahlzeit-Analyse fehlgeschlagen:", err);
    return Response.json(
      { error: "Das Foto konnte ich gerade nicht auswerten. Versuch es nochmal." },
      { status: 500 },
    );
  }
}
