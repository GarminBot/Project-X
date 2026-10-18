// Die Bewertungsfrage — der ABLAUF im proaktiven Lauf (lib/proactive.ts),
// rund alle zehn Minuten je Athlet. Die Regeln (wann, welcher Text) stehen in
// lib/bewertung.ts.
//
// GENAU EINMAL JE KONTO: die Zeile in `bewertungen` entsteht beim Fragen und
// ist die Reservierung (eindeutiger Index). Angelegt wird sie erst, wenn die
// Frage faellig ist UND zugestellt werden kann — eine Absage (kein Kanal) darf
// die Frage nicht verbrauchen. Ist sie einmal geschrieben, gilt sie als
// gestellt, auch wenn der Messenger sie ablehnt: sie steht dann im Web-Chat,
// und ein zweiter Versuch waere eine zweite Frage (dieselbe Regel wie beim
// Geburtstagsgruss).
//
// Kein Modell, keine Kosten — der Text ist fest.

import type { AthleteProfile } from "./repo";
import { addCoachMessage } from "./repo";
import { frageLage, frageText, istInsider } from "./bewertung";
import { bewertungVon, legeAnfrageAn } from "./bewertungRepo";
import { zustellen, zustellwege } from "./deliver";

export type FrageErgebnis = { status: "gesendet" | "wartet" | "ausgesetzt" | "schon-gefragt" | "fehler"; grund: string };

/**
 * Prueft die Frage fuer EINEN Athleten und stellt sie, wenn sie dran ist.
 * null = nichts zu protokollieren (noch keine 14 Tage, Insider, schon gefragt).
 * Wirft nie.
 */
export async function pruefeBewertungsfrage(p: {
  userId: string;
  profile: Pick<AthleteProfile, "setupCompletedAt" | "role" | "probezeitFreiDauerhaft">;
  jetzt?: Date;
  /** Ortszeit des Athleten in Minuten seit Mitternacht. */
  jetztMin: number;
  /** Heute ist sein Geburtstag — dann kommt die Frage morgen. */
  geburtstag: boolean;
  /** Ging in DIESEM Lauf schon eine Nachricht raus? Dann kommt die Frage im naechsten, fuer sich allein. */
  schonEineNachricht: boolean;
}): Promise<FrageErgebnis | null> {
  const jetzt = p.jetzt ?? new Date();
  const lage = frageLage({
    setupCompletedAt: p.profile.setupCompletedAt,
    jetzt,
    jetztMin: p.jetztMin,
    insider: istInsider(p.profile),
    geburtstag: p.geburtstag,
    schonEineNachricht: p.schonEineNachricht,
  });
  if (lage.still) return null;
  try {
    if (await bewertungVon(p.userId)) return null;
    if (!lage.faellig) return { status: "wartet", grund: lage.grund };

    // Vor der Reservierung: kann ueberhaupt jemand die Frage bekommen?
    const wege = await zustellwege(p.userId);
    if (!wege.moeglich) return { status: "ausgesetzt", grund: wege.grund ?? "Zustellung nicht möglich." };
    const kanal = wege.telegramChatId != null ? "telegram" : wege.whatsappTo != null ? "whatsapp" : "web";

    const id = await legeAnfrageAn(p.userId, kanal, jetzt);
    if (!id) return { status: "schon-gefragt", grund: "Ein anderer Lauf hat eben gefragt." };

    // ── AB HIER IST DIE FRAGE RESERVIERT ─────────────────────────────────
    const tage = Math.floor((jetzt.getTime() - (p.profile.setupCompletedAt?.getTime() ?? jetzt.getTime())) / 86_400_000);
    const text = frageText(tage);
    // Erst in den Verlauf, dann zustellen: bei „nur Web-Chat“ laeuft kein
    // Messenger, und die Antwort braucht die Frage im Verlauf (ihr Marker
    // sagt, worauf eine blanke „4“ antwortet).
    try {
      await addCoachMessage(p.userId, "assistant", text);
    } catch (err) {
      console.error(`Bewertungsfrage ${p.userId}: Speichern im Verlauf fehlgeschlagen:`, err);
    }
    const z = await zustellen(wege, text, `Bewertungsfrage ${p.userId}`);
    if (!z.ok) return { status: "fehler", grund: `Frage steht im Web-Chat, der Messenger hat sie nicht angenommen: ${z.fehler}` };
    return { status: "gesendet", grund: `${lage.grund}${z.kanal === "web" ? " Nur im Web-Chat (kein Messenger)." : ""}` };
  } catch (err) {
    console.error(`Bewertungsfrage ${p.userId} fehlgeschlagen:`, err);
    return { status: "fehler", grund: err instanceof Error ? err.message : String(err) };
  }
}
