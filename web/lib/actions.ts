"use server";

import { revalidatePath } from "next/cache";
import { LEVELS, SPORTS, type Level, type Sport } from "./framework";
import { setProfileCookies } from "./profile";

export async function updateProfile(formData: FormData) {
  const sportValue = formData.get("sport")?.toString();
  const levelValue = formData.get("level")?.toString();

  const sport = SPORTS.find((s) => s.id === sportValue)?.id;
  const level = LEVELS.find((l) => l.id === levelValue)?.id;

  if (!sport || !level) {
    throw new Error("Ungültige Sportart oder Level.");
  }

  await setProfileCookies(sport as Sport, level as Level);

  revalidatePath("/");
  revalidatePath("/plan");
  revalidatePath("/profil");
}
