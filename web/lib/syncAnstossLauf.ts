// Der Ablauf des Sync-Anstosses: nachsehen, reservieren, zustellen. Die Regeln
// stehen in lib/syncAnstoss.ts (rein, ohne Datenbank); hier nur, was dafuer
// geladen und geschrieben werden muss. Gerufen vom proaktiven Lauf
// (lib/proactive.ts) direkt nach der Aufwach-Pruefung.

import type { AthleteProfile } from "./repo";
import {
  addCoachMessage,
  claimNotification,
  confirmNotification,
  getConnectionOhneToken,
  getEigeneNachrichtenZeiten,
  getSchlafQuellenSeit,
  releaseNotification,
} from "./repo";
import { zustellen, zustellwege } from "./deliver";
import { shiftIsoDate } from "./time";
import { vornameOderNull } from "./vorname";
import {
  SCHLAF_QUELLEN_TAGE,
  SYNC_ANSTOSS_ART,
  anstossLage,
  anstossText,
  schlafNurVomIphone,
  wachBeleg,
} from "./syncAnstoss";
import { antwortZuerst } from "./antwortZuerst";

export type SyncAnstossErgebnis = {
  status: "gesendet" | "wartet" | "schon-gesendet" | "entfaellt" | "fehler";
  grund: string;
};

/**
 * null heisst: heute kein Thema (Morgennachricht schon raus oder bereit, Nacht
 * da, Fenster zu, keine Sync-App, Schlaf auch aus anderer Quelle) — dann
 * erscheint auf /admin keine Zeile. Die billigen Pruefungen stehen vorn, damit
 * der Normalfall keine einzige Abfrage kostet.
 */
export async function pruefeSyncAnstoss(p: {
  userId: string;
  profile: Pick<AthleteProfile, "morningBriefingEnabled" | "morningBriefingLastSentDate" | "timezone" | "name">;
  heuteIso: string;
  jetztMin: number;
  untergrenzeMin: number;
  schlafHeute: number | null;
  morgennachrichtBereit: boolean;
  fensterZu: boolean;
  /** Ging in diesem Lauf schon eine Nachricht raus? Dann im naechsten Takt. */
  schonEineNachricht: boolean;
}): Promise<SyncAnstossErgebnis | null> {
  if (!p.profile.morningBriefingEnabled || p.profile.morningBriefingLastSentDate === p.heuteIso) return null;
  if (p.morgennachrichtBereit || p.fensterZu || p.schlafHeute != null || p.jetztMin < p.untergrenzeMin) return null;

  const conn = await getConnectionOhneToken(p.userId, "apple_health");
  const meta = (conn?.meta as Record<string, unknown> | null) ?? null;
  const syncAppGekoppelt = Boolean(meta && typeof meta.syncApp === "object" && meta.syncApp);
  if (!syncAppGekoppelt) return null;
  const schlafQuellen = await getSchlafQuellenSeit(p.userId, shiftIsoDate(p.heuteIso, -SCHLAF_QUELLEN_TAGE));
  if (!schlafNurVomIphone({ syncAppGekoppelt, schlafQuellen })) return null;

  const lieferung = (meta?.letzteLieferung as { at?: string } | undefined)?.at ?? null;
  const beleg = wachBeleg({
    heuteIso: p.heuteIso,
    zeitzone: p.profile.timezone,
    letzteLieferung: lieferung,
    eigeneNachrichten: await getEigeneNachrichtenZeiten(p.userId, 30),
  });
  const lage = anstossLage({
    jetztMin: p.jetztMin,
    untergrenzeMin: p.untergrenzeMin,
    schlafHeute: p.schlafHeute,
    morgennachrichtBereit: p.morgennachrichtBereit,
    fensterZu: p.fensterZu,
    beleg,
  });
  if (!lage.faellig) return { status: "wartet", grund: lage.grund };
  if (p.schonEineNachricht) return { status: "wartet", grund: `${lage.grund} Eben ging schon eine Nachricht raus — im nächsten Lauf.` };

  // Ohne Messenger sieht ihn niemand: ein Anstoss im Web-Chat, eine App auf
  // dem iPhone zu oeffnen, liest erst, wer ohnehin am Rechner sitzt.
  const wege = await zustellwege(p.userId);
  if (!wege.moeglich || wege.nurWebChat) return { status: "entfaellt", grund: `${lage.grund} Kein Messenger verbunden.` };

  if (!(await claimNotification(p.userId, SYNC_ANSTOSS_ART, p.heuteIso))) {
    return { status: "schon-gesendet", grund: "Heute schon angestossen." };
  }
  const text = anstossText(vornameOderNull(p.profile.name));
  try {
    await antwortZuerst(p.userId);
    const r = await zustellen(wege, text, "Sync-Anstoss");
    if (!r.ok) {
      await releaseNotification(p.userId, SYNC_ANSTOSS_ART, p.heuteIso);
      return { status: "fehler", grund: r.fehler ?? "Zustellung fehlgeschlagen." };
    }
    await confirmNotification(p.userId, SYNC_ANSTOSS_ART, p.heuteIso);
    // Im Verlauf, damit der Coach weiss, worauf "ist offen" antwortet.
    await addCoachMessage(p.userId, "assistant", text).catch(() => {});
    return { status: "gesendet", grund: lage.grund };
  } catch (err) {
    await releaseNotification(p.userId, SYNC_ANSTOSS_ART, p.heuteIso).catch(() => {});
    return { status: "fehler", grund: err instanceof Error ? err.message : String(err) };
  }
}
