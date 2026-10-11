// Deine Entscheidung — derselbe Weg fuer den Telegram-Knopf und die Seite.
//
// Ja → sofort ausfuehren, wenn die Aktion faellig ist (ein geplanter Beitrag
// wartet auf seinen Zeitpunkt, den Rest uebernimmt der Takt). Danach wird die
// Telegram-Nachricht umgeschrieben, damit dort steht, was passiert ist.

import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { marketingAktionen } from "@/db/schema";
import { eigeneBilder } from "./aktionen";
import { entscheide, fuehreFaelligeAus, WARTEN_AUF_VERBINDUNG_TAGE, type Entscheid } from "./aktionenRepo";
import { machRueckgaengig, standardAusfuehrer } from "./ausfuehrung";
import { schliesseNachricht } from "./freigabeTelegram";

const STATUS_TEXT: Record<string, string> = {
  freigegeben: "freigegeben",
  abgelehnt: "abgelehnt",
  verfallen: "verfallen (48 h ohne Antwort)",
  ausgefuehrt: "ausgeführt",
  fehlgeschlagen: "fehlgeschlagen",
  blockiert: "blockiert",
  ausfuehrung: "wird gerade ausgeführt",
  rueckgaengig: "rückgängig gemacht",
};

export async function entscheideUndFuehreAus(
  id: string,
  e: Entscheid,
  wunsch?: string,
  /** ueberTelegram: der Knopf in Telegram — dort zaehlt ein Ja fuer eigene Folien nur, wenn die Bilder nachweislich gezeigt wurden. */
  opts: { ueberTelegram?: boolean } = {},
): Promise<{ ok: boolean; kurz: string }> {
  if (e === "ja" && opts.ueberTelegram) {
    // Eine selbst gestaltete Folie geht nie ohne deinen Blick hinaus
    // (schlageVor). In Telegram heisst das: die Bilder standen ueber der
    // Nachricht (freigabeTelegram.ts meldeWartende). Sonst nur auf der Seite.
    const [a] = await db.select({ typ: marketingAktionen.typ, nutzlast: marketingAktionen.nutzlast, telegram: marketingAktionen.telegram }).from(marketingAktionen).where(eq(marketingAktionen.id, id)).limit(1);
    if (a && eigeneBilder(a.typ, a.nutzlast as Record<string, unknown>).length && (a.telegram as { bilderGezeigt?: boolean } | null)?.bilderGezeigt !== true) {
      return { ok: false, kurz: "Selbst gestaltete Bilder — bitte auf der Seite ansehen und dort freigeben." };
    }
  }
  // Auf der Seite auch, solange Marke & Recht (Routine) noch nicht geurteilt
  // hat — dein Ja ist die letzte Instanz. Telegram kennt diese Aktionen nicht.
  const r = await entscheide(id, e, wunsch, new Date(), { auchInPruefung: !opts.ueberTelegram });
  if (!r.ok) return { ok: false, kurz: r.status === "pruefung" ? "Wartet noch auf Marke & Recht — auf der Seite entscheiden." : `Schon entschieden: ${STATUS_TEXT[r.status] ?? r.status}.` };
  if (e !== "ja") {
    const zusatz = e === "aendern" ? `✎ Zurück an die Rolle: „${(wunsch ?? "").slice(0, 200)}“` : "✗ Abgelehnt";
    await schliesseNachricht(id, zusatz);
    return { ok: true, kurz: e === "aendern" ? "Geht mit deinem Wunsch zurück an die Rolle." : "Abgelehnt." };
  }
  const [a] = await db.select({ ausfuehrenAb: marketingAktionen.ausfuehrenAb }).from(marketingAktionen).where(eq(marketingAktionen.id, id)).limit(1);
  if (a?.ausfuehrenAb && a.ausfuehrenAb.getTime() > Date.now()) {
    await schliesseNachricht(id, `✓ Freigegeben — geht am ${a.ausfuehrenAb.toISOString().slice(0, 16).replace("T", " ")} UTC hinaus.`);
    return { ok: true, kurz: "Freigegeben — geht zum geplanten Zeitpunkt hinaus." };
  }
  const [ergebnis] = await fuehreFaelligeAus(standardAusfuehrer(), { nurId: id, max: 1 });
  if (!ergebnis) {
    await schliesseNachricht(id, "✓ Freigegeben — wird im nächsten Takt ausgeführt.");
    return { ok: true, kurz: "Freigegeben." };
  }
  if (ergebnis.status === "ausgefuehrt") {
    await schliesseNachricht(id, "✓ Freigegeben und ausgeführt.");
    return { ok: true, kurz: "Freigegeben und ausgeführt." };
  }
  if (ergebnis.status === "wartet-verbindung") {
    const plattform = ergebnis.fehler?.split(" ist nicht verbunden")[0] ?? "Die Plattform";
    await schliesseNachricht(
      id,
      `✓ Freigegeben — wartet auf die Verbindung: ${plattform} ist noch nicht verbunden. Geht von selbst hinaus, sobald sie steht (höchstens ${WARTEN_AUF_VERBINDUNG_TAGE} Tage).`,
    );
    return { ok: true, kurz: `Freigegeben — wartet auf die Verbindung (${plattform}).` };
  }
  await schliesseNachricht(id, `✓ Freigegeben, aber fehlgeschlagen: ${(ergebnis.fehler ?? "").slice(0, 300)}`);
  return { ok: false, kurz: `Fehlgeschlagen: ${ergebnis.fehler ?? "unbekannt"}` };
}

/** Rueckgaengig — nur fuer ausgefuehrte Aktionen, die ein Rueckgaengig mitgebracht haben. */
export async function machAktionRueckgaengig(id: string): Promise<{ ok: boolean; text: string }> {
  const [a] = await db
    .update(marketingAktionen)
    .set({ status: "ausfuehrung", updatedAt: new Date() })
    .where(and(eq(marketingAktionen.id, id), eq(marketingAktionen.status, "ausgefuehrt")))
    .returning();
  if (!a) return { ok: false, text: "Nur eine ausgeführte Aktion lässt sich rückgängig machen (oder sie wird gerade bearbeitet)." };
  const zurueck = async (status: string) => db.update(marketingAktionen).set({ status, updatedAt: new Date() }).where(eq(marketingAktionen.id, id));
  if (!a.rueckgaengig) {
    await zurueck("ausgefuehrt");
    return { ok: false, text: "Diese Aktion lässt sich nicht rückgängig machen (z. B. ein veröffentlichter Beitrag)." };
  }
  try {
    await machRueckgaengig(a.rueckgaengig as Record<string, unknown>);
    await zurueck("rueckgaengig");
    return { ok: true, text: "Rückgängig gemacht." };
  } catch (err) {
    await zurueck("ausgefuehrt");
    return { ok: false, text: `Rückgängig fehlgeschlagen: ${err instanceof Error ? err.message : String(err)}` };
  }
}
