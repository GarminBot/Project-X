"use server";

// Die Knoepfe auf /admin/whatsapp — nur fuer den Betreiber (requireAdmin:
// Rolle UND aktive MFA-Sitzung). Jeder Knopf ist ein Schritt aus
// ANLEITUNG-WHATSAPP.md, der sonst einen Befehl im Terminal oder Metas
// Vorlagen-Editor gebraucht haette.

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "./auth";
import { abonniereApp, registriereNummer, reicheVorlageEin, vorlagenStand, wabaId } from "./whatsappApi";
import { VORLAGEN } from "./whatsappVorlage";
import { ladeWhatsAppStand } from "./whatsappFenster";
import { sendeWhatsAppVonSichAus } from "./whatsappVersand";

function zurueck(ergebnis: { ok: true; text: string } | { ok: false; text: string }): never {
  revalidatePath("/admin/whatsapp");
  const p = ergebnis.ok ? `meldung=${encodeURIComponent(ergebnis.text)}` : `fehler=${encodeURIComponent(ergebnis.text)}`;
  redirect(`/admin/whatsapp?${p}`);
}

const text = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Schritt 10: die Nummer bei der Schnittstelle anmelden. */
export async function whatsappRegistrierenAction(formData: FormData) {
  await requireAdmin();
  const pin = formData.get("pin")?.toString().trim() ?? "";
  if (!/^\d{6}$/.test(pin)) zurueck({ ok: false, text: "Die PIN muss aus genau sechs Ziffern bestehen." });
  let ergebnis: { ok: true; text: string } | { ok: false; text: string };
  try {
    await registriereNummer(pin);
    ergebnis = { ok: true, text: "Registriert. Die PIN ist jetzt die zweistufige Verifizierung der Nummer — gut aufbewahren." };
  } catch (err) {
    ergebnis = { ok: false, text: `Meta hat abgelehnt: ${text(err)}` };
  }
  zurueck(ergebnis);
}

/** Schritt 12: unsere App fuer die Webhooks des Kontos anmelden. */
export async function whatsappAboSetzenAction() {
  await requireAdmin();
  const waba = wabaId();
  if (!waba) zurueck({ ok: false, text: "WHATSAPP_WABA_ID fehlt in Vercel (Schritt 7)." });
  let ergebnis: { ok: true; text: string } | { ok: false; text: string };
  try {
    await abonniereApp(waba!);
    ergebnis = { ok: true, text: "Webhook-Abo gesetzt." };
  } catch (err) {
    ergebnis = { ok: false, text: `Meta hat abgelehnt: ${text(err)}` };
  }
  zurueck(ergebnis);
}

/** Schritt 11: beide Vorlagen einreichen — nur die, die Meta noch nicht kennt. */
export async function whatsappVorlagenEinreichenAction() {
  await requireAdmin();
  const waba = wabaId();
  if (!waba) zurueck({ ok: false, text: "WHATSAPP_WABA_ID fehlt in Vercel (Schritt 7)." });
  const berichte: string[] = [];
  let fehler = false;
  try {
    const vorhanden = new Set((await vorlagenStand(waba!)).map((s) => s.name));
    for (const v of VORLAGEN) {
      if (vorhanden.has(v.name)) {
        berichte.push(`${v.name}: schon bei Meta`);
        continue;
      }
      try {
        const r = await reicheVorlageEin(waba!, v);
        berichte.push(`${v.name}: eingereicht (${r.status ?? "in Prüfung"}${r.category ? `, ${r.category}` : ""})`);
      } catch (err) {
        fehler = true;
        berichte.push(`${v.name}: abgelehnt — ${text(err)}`);
      }
    }
  } catch (err) {
    zurueck({ ok: false, text: `Meta nicht erreichbar: ${text(err)}` });
  }
  zurueck({ ok: !fehler, text: berichte.join(" · ") });
}

// Die Knoepfe sind Kurzbefehle: ein Tipp beantwortet die Schnellantwort
// (lib/engines/quickReply.ts) sofort, ohne Modellaufruf — und ohne dass der
// Coach auf eine Testnachricht antwortet, die er nie gesehen hat (sie steht
// nicht im Verlauf).
const TESTTEXT =
  "Test aus /admin/whatsapp: Die Nachricht ist angekommen.\n\nSo sieht eine Nachricht vom Coach aus — mit **fett** und __kursiv__. Tipp auf einen Knopf, die Antwort kommt sofort.\n\n[[antworten: /heute | /woche]]";

/**
 * Schritt 12: eine Nachricht an die eigene verknuepfte Nummer.
 * "vorlage" erzwingt den Weg ueber die Vorlage (wie nach 24 h Stille),
 * "normal" nimmt den Weg, den auch der Coach nehmen wuerde.
 */
export async function whatsappTestAction(formData: FormData) {
  const admin = await requireAdmin();
  const art = formData.get("art")?.toString() === "vorlage" ? "vorlage" : "normal";
  const stand = await ladeWhatsAppStand(admin.sub);
  if (!stand.to) zurueck({ ok: false, text: "Dein Konto hat kein WhatsApp verknüpft — erst im Coach-Chat verknüpfen." });
  let ergebnis: { ok: true; text: string } | { ok: false; text: string };
  try {
    const weg = await sendeWhatsAppVonSichAus(admin.sub, stand.to!, TESTTEXT, { erzwingeVorlage: art === "vorlage" });
    ergebnis = {
      ok: true,
      text:
        weg === "frei"
          ? "Gesendet als normale Nachricht (das 24-Stunden-Fenster war offen)."
          : `Gesendet als Vorlage ${weg === "vorlage" ? "coach_nachricht" : "coach_nachricht_kurz"} — in WhatsApp auf «Ganze Nachricht» tippen.`,
    };
  } catch (err) {
    ergebnis = { ok: false, text: `Nicht gesendet: ${text(err)}` };
  }
  zurueck(ergebnis);
}
