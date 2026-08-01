"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "./auth";
import { EINSTELLUNGS_TEXTE, speichereEngineSettings, STANDARD_ENGINE_SETTINGS } from "./engines/settings";
import type { EngineSettings } from "@/db/schema";

/**
 * Speichert die Engine-Schwellen. Nur Admins.
 *
 * Jeder Wert wird gegen einen Plausibilitätsbereich geprüft — eine vertippte
 * Null bei "Schlaf-Alarm unter" würde sonst dafür sorgen, dass nie wieder ein
 * Alarm ausgelöst wird, ohne dass es jemandem auffällt.
 */
const GRENZEN: Record<keyof EngineSettings, [number, number]> = {
  bemerkenswertDauerFaktor: [1.05, 5],
  bemerkenswertDistanzFaktor: [1.05, 5],
  tsbStarkErmuedet: [-100, 0],
  langePauseTage: [2, 60],
  rhrHinweisDelta: [1, 30],
  rhrAlarmDelta: [2, 40],
  rhrAbsolutAlarm: [60, 160],
  hrvHinweisSd: [0.5, 5],
  hrvAlarmSd: [0.5, 6],
  schlafHinweisH: [1, 10],
  schlafAlarmH: [0.5, 9],
  wakeGeduldStunden: [0, 12],
  wakeStabilMinuten: [0, 240],
  memoryBasisAnzahl: [1, 100],
  memoryTrefferAnzahl: [0, 100],
  memoryMaxZeichen: [100, 5000],
  memoryBudgetZeichen: [200, 40000],
  ernaehrungKalorienAnteil: [0.1, 1],
  ernaehrungKohlenhydratAnteil: [0.1, 1],
  wakeFruehestensStunde: [0, 12],
  wakeWachMinuten: [0, 180],
  wakeNachtSchutzStunde: [0, 8],
  wakeMinSchlafFruehstart: [0, 10],
  werkzeugeNachladen: [0, 1],
};

export async function saveEngineSettingsAction(formData: FormData) {
  const user = await requireAdmin();
  const patch: EngineSettings = {};
  const fehler: string[] = [];

  for (const key of Object.keys(STANDARD_ENGINE_SETTINGS) as (keyof EngineSettings)[]) {
    const roh = formData.get(key)?.toString().trim();
    if (!roh) continue;
    const wert = Number(roh.replace(",", "."));
    const [min, max] = GRENZEN[key];
    if (!Number.isFinite(wert) || wert < min || wert > max) {
      // Den deutschen Namen nennen, nicht den Feldschlüssel — die Meldung
      // liest ein Mensch, der das Feld auf der Seite wiederfinden muss.
      fehler.push(`„${EINSTELLUNGS_TEXTE[key].label}": ${roh} liegt ausserhalb von ${min}–${max}`);
      continue;
    }
    patch[key] = wert;
  }

  // Ein ungültiger Wert darf nicht als roher Fehler-Screen enden — sonst
  // steht der Admin vor einer weissen Seite und weiss nicht, welches Feld
  // gemeint war.
  if (fehler.length > 0) {
    redirect(`/admin?fehler=${encodeURIComponent(fehler.join("; "))}`);
  }

  await speichereEngineSettings(patch, user.sub);
  revalidatePath("/admin");
  redirect("/admin?gespeichert=1");
}

/** Setzt alle Schwellen auf die Vorgaben aus dem Code zurück. */
/**
 * Löscht ein Konto KOMPLETT und unwiderruflich — users-Zeile plus per
 * ON DELETE CASCADE alles, was daran hängt (Profil, Verbindungen inkl.
 * verschlüsselter Tokens, Aktivitäten, Gesundheitsdaten, Pläne, Chat-Verlauf,
 * Mahlzeiten, Gedächtnis, Wettkämpfe, Versand-Protokoll). Nur Admins.
 *
 * Zwei Schutzriegel: die E-Mail des Kontos muss zur Bestätigung wortgleich
 * eingetippt werden (verhindert einen Fehlklick in der Athleten-Liste), und
 * das EIGENE Konto ist gesperrt — sonst löscht sich der Admin selbst aus und
 * niemand kommt mehr an /admin.
 */
export async function deleteAthleteAction(formData: FormData) {
  const admin = await requireAdmin();
  const userId = formData.get("userId")?.toString() ?? "";
  const confirmEmail = formData.get("confirmEmail")?.toString().trim().toLowerCase() ?? "";
  if (!userId) redirect("/admin?fehler=Kein+Konto+gewaehlt");
  if (userId === admin.sub) redirect(`/admin?u=${userId}&fehler=${encodeURIComponent("Das eigene Admin-Konto kann nicht gelöscht werden.")}`);

  const { listAthletes, deleteUserCompletely } = await import("./repo");
  const konto = (await listAthletes()).find((a) => a.userId === userId);
  if (!konto) redirect("/admin?fehler=Konto+nicht+gefunden");
  if (konto.email.trim().toLowerCase() !== confirmEmail) {
    redirect(`/admin?u=${userId}&fehler=${encodeURIComponent("Bestätigung stimmt nicht — bitte die E-Mail-Adresse des Kontos exakt eintippen.")}`);
  }

  await deleteUserCompletely(userId);
  revalidatePath("/admin");
  redirect(`/admin?geloescht=${encodeURIComponent(konto.email)}`);
}

export async function resetEngineSettingsAction() {
  const user = await requireAdmin();
  await speichereEngineSettings(STANDARD_ENGINE_SETTINGS, user.sub);
  revalidatePath("/admin");
  redirect("/admin?gespeichert=1");
}
