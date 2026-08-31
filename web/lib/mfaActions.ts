"use server";

// Server Actions fuer den zweiten Faktor.
//
// Alles serverseitig, weil die Sitzungs-Cookies httpOnly sind (siehe
// lib/supabase/cookies.ts) — ein Browser-Client koennte die Sitzung gar nicht
// lesen. Der QR-Code kommt deshalb als fertiges SVG vom Server.
import { revalidatePath } from "next/cache";
import { requireExistingUser } from "./auth";
import {
  bestaetigeEinrichtung,
  entferneEigenenFaktor,
  entferneFaktorAlsAdmin,
  mfaLage,
  starteEinrichtung,
} from "./supabase/mfa";

export type MfaState = {
  ok?: boolean;
  text?: string;
  /** Nur waehrend der Einrichtung gesetzt. */
  qr?: string;
  geheimnis?: string;
  faktorId?: string;
};

export async function starteMfaAction(_prev: MfaState, _formData: FormData): Promise<MfaState> {
  const user = await requireExistingUser();
  if (user.quelle !== "supabase") {
    return {
      ok: false,
      text: "Für den zweiten Faktor musst du dich einmal neu anmelden. Melde dich ab und wieder an, dann geht es.",
    };
  }
  const erg = await starteEinrichtung(user.name || user.email);
  if (!erg.ok) return { ok: false, text: erg.fehler };
  return { qr: erg.qr, geheimnis: erg.geheimnis, faktorId: erg.faktorId };
}

export async function bestaetigeMfaAction(prev: MfaState, formData: FormData): Promise<MfaState> {
  await requireExistingUser();
  const faktorId = formData.get("faktorId")?.toString() ?? prev.faktorId ?? "";
  const code = formData.get("code")?.toString() ?? "";
  if (!faktorId) return { ...prev, ok: false, text: "Die Einrichtung ist abgelaufen. Bitte neu starten." };
  if (!/^\d{6}$/.test(code.replace(/\s/g, ""))) {
    return { ...prev, ok: false, text: "Bitte den sechsstelligen Code aus der App eingeben." };
  }
  const erg = await bestaetigeEinrichtung(faktorId, code);
  if (!erg.ok) return { ...prev, ok: false, text: erg.fehler };
  revalidatePath("/profil");
  return {
    ok: true,
    text: "Zweiter Faktor ist aktiv. Ab jetzt fragt die Anmeldung nach einem Code aus deiner App.",
  };
}

export async function entferneMfaAction(_prev: MfaState, formData: FormData): Promise<MfaState> {
  await requireExistingUser();
  const faktorId = formData.get("faktorId")?.toString() ?? "";
  if (!faktorId) return { ok: false, text: "Kein Faktor angegeben." };
  const erg = await entferneEigenenFaktor(faktorId);
  if (!erg.ok) return { ok: false, text: erg.fehler };
  revalidatePath("/profil");
  return { ok: true, text: "Der zweite Faktor ist entfernt. Die Anmeldung läuft wieder nur über das Passwort." };
}

/**
 * Der Notausgang fuer den Betreiber: den Faktor eines ausgesperrten Athleten
 * entfernen. Es gibt keine Wiederherstellungs-Codes — ohne diesen Weg waere
 * ein verlorenes Handy das Ende des Kontos.
 */
export async function adminEntferntMfaAction(_prev: MfaState, formData: FormData): Promise<MfaState> {
  const { requireAdmin } = await import("./auth");
  await requireAdmin();
  const userId = formData.get("userId")?.toString() ?? "";
  if (!userId) return { ok: false, text: "Kein Konto angegeben." };
  const erg = await entferneFaktorAlsAdmin(userId);
  if (!erg.ok) return { ok: false, text: erg.fehler };
  revalidatePath("/admin");
  return {
    ok: true,
    text:
      erg.entfernt === 0
        ? "Für dieses Konto war kein zweiter Faktor eingerichtet."
        : `${erg.entfernt} Faktor(en) entfernt. Der Athlet ist dabei auf allen Geräten abgemeldet worden und kann sich wieder nur mit dem Passwort anmelden.`,
  };
}

/** Fuer die Anzeige auf /profil. */
export async function leseMfaLage() {
  return mfaLage();
}
