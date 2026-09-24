"use server";

// Die Knoepfe auf /admin/videos — nur fuer den Betreiber (requireAdmin: Rolle
// UND aktive MFA-Sitzung). Was mit den Daten passiert, steht in
// lib/uebungVideoKern.ts (entsperreAlsBetreiber, sperreAlsBetreiber).

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "./auth";
import { entsperreAlsBetreiber, sperreAlsBetreiber, type Ergebnis } from "./uebungVideoKern";

async function sicher(was: string, f: () => Promise<Ergebnis>): Promise<Ergebnis> {
  try {
    return await f();
  } catch (err) {
    console.error(`uebungVideo admin ${was}:`, err instanceof Error ? err.message : err);
    return { ok: false, error: "Das ging gerade nicht — versuch es gleich nochmals." };
  }
}

function zurueck(r: Ergebnis, erfolg: string): never {
  revalidatePath("/admin/videos");
  revalidatePath("/admin");
  revalidatePath("/plan");
  const p = r.ok ? `meldung=${encodeURIComponent(erfolg)}` : `fehler=${encodeURIComponent(r.error)}`;
  redirect(`/admin/videos?${p}`);
}

/** Sperre aufheben; mit `zeigen=1` wird das Video gleich wieder das gezeigte. */
export async function videoEntsperrenAdminAction(formData: FormData) {
  await requireAdmin();
  const schluessel = formData.get("schluessel")?.toString() ?? "";
  const videoId = formData.get("videoId")?.toString() ?? "";
  const zeigen = formData.get("zeigen") === "1";
  const r = await sicher("entsperren", () => entsperreAlsBetreiber(schluessel, videoId, zeigen));
  zurueck(r, zeigen ? "Entsperrt — die Übung zeigt es wieder." : "Entsperrt — das Video ist wieder ein Kandidat.");
}

/** Ein Video sperren, z.B. eine schlechte Wahl eines Athleten. */
export async function videoSperrenAdminAction(formData: FormData) {
  await requireAdmin();
  const schluessel = formData.get("schluessel")?.toString() ?? "";
  const videoId = formData.get("videoId")?.toString() ?? "";
  const r = await sicher("sperren", () => sperreAlsBetreiber(schluessel, videoId));
  zurueck(r, "Gesperrt — die Übung zeigt es niemandem mehr.");
}
