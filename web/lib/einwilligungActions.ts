"use server";

// Der eine Handgriff auf /einwilligung: beide Punkte bestaetigen, Zeitpunkt
// und Fassung festhalten, weiter dorthin, wo der Athlet hinwollte. Die Regeln
// (Fassung, Ruecksprung) stehen in lib/einwilligung.ts.

import { redirect } from "next/navigation";
import { requireExistingUser } from "./auth";
import { einwilligungsFassung, einwilligungsZiel } from "./einwilligung";
import { inhaltsSeite } from "./landingDoc";
import { setzeEinwilligung } from "./repo";

export async function gibEinwilligungAction(formData: FormData): Promise<void> {
  const user = await requireExistingUser();
  const ziel = einwilligungsZiel(formData.get("weiter"));
  // Beide Haekchen sind im Formular Pflicht; hier noch einmal, weil ein
  // Formular ohne Browser (oder mit entferntem `required`) sonst durchkaeme.
  if (formData.get("gesundheit") !== "ja" || formData.get("agb") !== "ja") {
    redirect(`/einwilligung?fehler=1&weiter=${encodeURIComponent(ziel)}`);
  }
  const fassung = einwilligungsFassung({
    agb: inhaltsSeite("agb").text,
    datenschutz: inhaltsSeite("datenschutz").text,
  });
  await setzeEinwilligung(user.sub, fassung);
  redirect(ziel);
}
