// Die Erinnerung vor dem Ende einer Abo-Pause (03.11.2026, lib/aboPause.ts).
//
// Entscheid Fynn: "3 Tage vor Pausenende ein fester Satz (ohne KI): ab wann
// der Coach zurück ist und wann gezahlt wird". Es geht um eine Zahlung nach
// Wochen der Stille — die soll niemanden ueberraschen.
//
// ── WARUM EIN EIGENER DURCHGANG ─────────────────────────────────────────────
// Aus denselben zwei Gruenden wie die Probezeit-Mails (lib/probezeitMail.ts):
// der Athleten-Lauf (lib/proactive.ts) sieht nur Konten mit
// Geraeteverbindung, und dort haengt alles an darfProaktiv — das in der Pause
// "ausgesetzt" sagt. Ein Modell faellt nicht an: der Text steht fest.
//
// ── WIE SIE ANKOMMT ─────────────────────────────────────────────────────────
// Im Messenger, wenn einer verbunden ist (WhatsApp ueber
// sendeWhatsAppVonSichAus — nach Wochen Pause ist das 24-Stunden-Fenster zu),
// und immer im Chatverlauf. Ohne Messenger als Mail, sonst erfuehre ein
// Athlet, der nur die App nutzt, von der Zahlung erst auf dem Kontoauszug.
// Einmal je Pause: der Schluessel ist ihr Ende (sent_notifications) — wird
// das Ende verschoben, erinnert die neue Pause zu Recht neu.

import { addCoachMessage, claimNotification, confirmNotification, getUserMailKontakt, leseProbezeitKandidaten, releaseNotification } from "./repo";
import { erinnerungFaellig, pauseErinnerungText } from "./aboPause";
import { aboEndeSatz, datumText, PREISE } from "./abo";
import { probezeitAktiv } from "./probezeit";
import { aboLink, mailVersandKonfiguriert, sendeMail } from "./mail";
import { anrede, baueMail } from "./mailLayout";
import { zeitzoneOderZurich, zonenTeile } from "./time";
import { MAIL_FRUEHESTENS_STUNDE, MAIL_SPAETESTENS_STUNDE } from "./probezeitMail";
import { gemischt, taktGrenze, type TaktGrenze } from "./taktGrenze";
import { antwortZuerst } from "./antwortZuerst";

export const ERINNERUNG_ART = "abo-pause-ende";

/** Die Mail fuer Athleten ohne Messenger — dieselben Angaben wie die Nachricht. */
export function pauseErinnerungMail(p: {
  name: string | null;
  bisIso: string;
  zahlungIso: string;
  plan: "monat" | "jahr" | null;
  /** Waehrend der Pause gekuendigt: am Zahltag endet das Abo (wie pauseErinnerungText). */
  gekuendigt?: boolean;
}): { betreff: string; text: string; html: string } {
  const bis = datumText(p.bisIso);
  const zahlung = datumText(p.zahlungIso);
  const betrag = p.plan ? `${PREISE[p.plan].chf} CHF` : "der Abo-Betrag";
  // Ohne angehaengte Tage endet ein gekuendigtes Abo mit der Pause — dann
  // kommt der Coach nicht zurueck, und die Mail sagt, wie es doch weitergeht.
  const endetMitPause = p.gekuendigt === true && p.zahlungIso <= p.bisIso;
  const danach = p.gekuendigt
    ? `**Dein Abo ist gekündigt** und endet am ${zahlung} — belastet wird nichts mehr.`
    : `**Nächste Zahlung am ${zahlung}** (${betrag}).`;
  const danachKurz = p.gekuendigt ? aboEndeSatz(p.zahlungIso) : `Nächste Zahlung am ${zahlung} (${betrag}).`;
  return {
    betreff: `Deine Pause endet am ${bis}`,
    ...baueMail({
      titel: endetMitPause ? `Am ${bis} endet deine Pause` : `Am ${bis} bin ich wieder da`,
      vorschau: endetMitPause ? `Deine Pause endet am ${bis}, und mit ihr dein gekündigtes Abo.` : `Deine Pause endet am ${bis}. ${danachKurz}`,
      bloecke: [
        { art: "text", inhalt: `${anrede(p.name)} — deine Pause bei Sniixx endet am **${bis}**.` },
        {
          art: "punkte",
          punkte: endetMitPause
            ? [danach, "Willst du weitermachen, nimm die Kündigung auf der Abo-Seite unter „Abo verwalten“ zurück."]
            : ["**Der Coach ist zurück** und stellt dir einen neuen Plan zusammen.", danach],
        },
        { art: "knopf", text: "Abo öffnen", href: `${aboLink()}#pause` },
        ...(endetMitPause ? [] : [{ art: "klein" as const, inhalt: "Länger pausieren oder früher zurück geht auf der Abo-Seite." }]),
        { art: "klein", inhalt: "— Fynn von Sniixx" },
      ],
      fussnote: "Du bekommst diese Mail einmalig, weil deine Pause zu Ende geht.",
    }),
  };
}

export type ErinnerungsStatus = "gesendet" | "schon-gesendet" | "fehler" | "kein-weg";

/** Eine Erinnerung zustellen — reserviert, gesendet, bestaetigt; scheitert sie, wird freigegeben. */
async function erinnere(p: {
  userId: string;
  bisIso: string;
  zahlungIso: string;
  rest: number;
  plan: "monat" | "jahr" | null;
  gekuendigt: boolean;
}): Promise<{ status: ErinnerungsStatus; grund: string }> {
  if (!(await claimNotification(p.userId, ERINNERUNG_ART, p.bisIso))) return { status: "schon-gesendet", grund: "" };
  const text = pauseErinnerungText({ bisIso: p.bisIso, zahlungIso: p.zahlungIso, rest: p.rest, abo: { plan: p.plan }, gekuendigt: p.gekuendigt });
  try {
    // Dynamisch: lib/deliver zieht Telegram und WhatsApp mit — nur, wenn
    // wirklich jemand erinnert wird.
    const { zustellwege, zustellen } = await import("./deliver");
    const wege = await zustellwege(p.userId);
    const messenger = wege.telegramChatId != null || wege.whatsappTo != null;
    await antwortZuerst(p.userId);
    // Zuerst in den Verlauf: dort liest sie auch, wer nur die App benutzt.
    await addCoachMessage(p.userId, "assistant", text).catch((err) => console.warn("[Pause-Erinnerung] nicht im Verlauf:", err));
    if (messenger) {
      const r = await zustellen(wege, text, "pause-erinnerung");
      if (!r.ok) throw new Error(r.fehler ?? "Messenger hat die Nachricht nicht angenommen");
    } else {
      if (!mailVersandKonfiguriert()) throw new Error("Kein Messenger und kein Mailversand (RESEND_API_KEY fehlt)");
      const kontakt = await getUserMailKontakt(p.userId);
      if (!kontakt?.email) throw new Error("Kein Messenger und keine E-Mail-Adresse am Konto");
      const versand = await sendeMail({
        an: kontakt.email,
        ...pauseErinnerungMail({ name: kontakt.name, bisIso: p.bisIso, zahlungIso: p.zahlungIso, plan: p.plan, gekuendigt: p.gekuendigt }),
        idempotenzSchluessel: `${ERINNERUNG_ART}:${p.userId}:${p.bisIso}`,
      });
      if (!versand.ok) throw new Error(versand.fehler);
    }
  } catch (err) {
    await releaseNotification(p.userId, ERINNERUNG_ART, p.bisIso).catch(() => {});
    const grund = err instanceof Error ? err.message : String(err);
    console.error(`[Pause-Erinnerung] ${p.userId} nicht erinnert:`, grund);
    return { status: grund.startsWith("Kein Messenger") ? "kein-weg" : "fehler", grund };
  }
  await confirmNotification(p.userId, ERINNERUNG_ART, p.bisIso);
  return { status: "gesendet", grund: "" };
}

/**
 * Der Durchgang: einmal je Cron-Tick ueber alle eingerichteten Konten — EINE
 * Abfrage (dieselbe wie die Probezeit-Mails), der Rest ist Rechnung. Nur mit
 * scharfer Bezahlschranke, nur tagsueber in der Zone des Athleten. Wirft nie.
 */
export async function pruefePauseErinnerungen(
  env: NodeJS.ProcessEnv = process.env,
  jetzt = new Date(),
  /** Dieselben Grenzen je Takt wie bei den Probezeit-Mails (lib/taktGrenze.ts). */
  takt: { grenze?: TaktGrenze; mische?: <T>(liste: readonly T[]) => T[] } = {},
): Promise<{
  gesendet: number;
  fehler: number;
  meldungen: string[];
}> {
  const summe = { gesendet: 0, fehler: 0, meldungen: [] as string[] };
  if (!probezeitAktiv(env)) return summe;
  let kandidaten: Awaited<ReturnType<typeof leseProbezeitKandidaten>>;
  try {
    kandidaten = await leseProbezeitKandidaten();
  } catch (err) {
    console.error("[Pause-Erinnerung] Kandidaten nicht lesbar:", err);
    return { ...summe, fehler: 1, meldungen: ["Kandidaten nicht lesbar"] };
  }
  const grenze = takt.grenze ?? taktGrenze();
  for (const k of (takt.mische ?? gemischt)(kandidaten)) {
    if (grenze.voll()) break;
    const zone = zeitzoneOderZurich(k.timezone);
    const faellig = erinnerungFaellig({ abo: k.abo, zone, jetzt });
    if (!faellig) continue;
    const { hour } = zonenTeile(jetzt, zone);
    if (hour < MAIL_FRUEHESTENS_STUNDE || hour > MAIL_SPAETESTENS_STUNDE) continue;
    try {
      const r = await erinnere({ userId: k.userId, ...faellig, plan: k.abo.plan });
      if (r.status === "gesendet") summe.gesendet++;
      if (r.status === "fehler" || r.status === "kein-weg") summe.fehler++;
      if (r.status !== "schon-gesendet") grenze.gezaehlt();
      if (r.status !== "schon-gesendet") summe.meldungen.push(`${k.userId.slice(0, 8)}: ${r.status}${r.grund ? ` — ${r.grund}` : ""}`);
    } catch (err) {
      summe.fehler++;
      console.error(`[Pause-Erinnerung] Lauf fuer ${k.userId} fehlgeschlagen:`, err);
    }
  }
  return summe;
}
