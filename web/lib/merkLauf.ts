// Der Merk-Lauf: einmal am Tag liest ein guenstiges Modell nach, was der Athlet geschrieben
// hat, und legt Abmachungen, Wuensche und Fakten ins Gedaechtnis, die der Coach im Gespraech
// nicht selbst gemerkt hat (Fynn, 22.12.2026: "er soll nie mehr etwas einfach so vergessen").
//
// Er schreibt dem Athleten nichts. Was das Modell vorschlaegt, prueft
// lib/engines/merkPruefung.ts am Wortlaut; was durchkommt, steht mit der Quelle "aus-chat"
// auf /profil, wie jeder andere Eintrag loeschbar.
//
// Er laeuft in der Planpflege (app/api/cron/plan-review) VOR der Planung: ein Neuaufbau
// desselben Laufs plant dann schon mit dem, was gestern abgemacht wurde. Der Zustand
// ("bis wohin gelesen") ist die Zeile in sent_notifications, die ihn auch auf einmal am Tag
// begrenzt, wie "plan-netz". Scheitert er, gibt er den Tag wieder frei, und der naechste Lauf
// liest dieselben Nachrichten; geht der ganze Tag verloren, liest der naechste sie mit.

import { darfProaktiv } from "./budget";
import { MERK_SOURCE } from "./engines/episodisch";
import { MERK_SCHEMA, MERK_SYSTEM, merkAnfrage, pruefeMerkAntwort, type MerkErgebnis, type MerkKontext } from "./engines/merkPruefung";
import { ohneCodeMarker } from "./chatMarker";
import { regelZeilen } from "./festeRegeln";
import { merkeTextVorliebe } from "./laengenWunsch";
import { schluesselVorhanden } from "./llm/aufruf";
import { routeFuerAthlet } from "./llm/modellWahl";
import { makroplanBlock } from "./makroplan";
import { strukturierterAufruf } from "./llm/strukturiert";
import {
  addMemoryEntry,
  claimNotification,
  confirmNotification,
  getCoachMessageRows,
  getMemoryEntries,
  letzterMerkLauf,
  markiereErsetzt,
  releaseNotification,
  type AthleteProfile,
} from "./repo";
import { vorliebenZeile } from "./textVorlieben";
import { zeitzoneOderZurich } from "./time";

/** So weit zurueck liest er: genau das Fenster, das auch der Coach im Chat sieht. */
export const MERK_TAGE = 4;
const MERK_ART = "merk-lauf";
/** Gemessen 4 bis 22 s; danach lieber der naechste Lauf. */
const MERK_FRIST_MS = 90_000;

/** Der Modellaufruf. Wirft bei Fehlern — der Aufrufer gibt den Tag dann wieder frei. */
export async function frageMerkModell(userId: string, k: MerkKontext): Promise<unknown> {
  // Dieselbe interne Umform-Aufgabe wie die Zerlegung der Einrichtung (lib/wochenstrukturText.ts).
  const routing = await routeFuerAthlet(userId, "profile_update", undefined, { fremdErlaubt: true });
  if (!schluesselVorhanden(routing.model)) throw new Error("kein Schluessel fuer das Modell des Merk-Laufs");
  const abbruch = new AbortController();
  const timer = setTimeout(() => abbruch.abort(), MERK_FRIST_MS);
  try {
    const antwort = await strukturierterAufruf({
      userId,
      label: "gedaechtnis",
      notwendig: true,
      herkunft: routing.grund,
      model: routing.model,
      // Das Denken zaehlt gegen dieselbe Grenze: mit 4'000 schnitt es die Liste ab.
      maxTokens: Math.max(routing.maxTokens, 16_000),
      thinking: routing.thinking,
      // Mehr Denken als die Umform-Aufgabe, deren Modell er benutzt. Am 22.12.2026 am Chat
      // eines MX-Athleten gemessen: mit "medium" fand er "nach MX 20 Minuten ausfahren" in 6 von 6
      // Laeufen, mit "low" in 2 von 5, bei gleichen Kosten (0.1 bis 0.4 Rappen je Lauf).
      reasoningEffort: "medium",
      system: MERK_SYSTEM,
      schema: MERK_SCHEMA as unknown as Record<string, unknown>,
      inhalt: [{ art: "text", text: merkAnfrage(k) }],
      signal: abbruch.signal,
    });
    if (antwort.stopReason === "max_tokens" || antwort.stopReason === "length") throw new Error("Antwort abgeschnitten");
    return JSON.parse(antwort.text || "{}");
  } finally {
    clearTimeout(timer);
  }
}

/** Das Ergebnis schreiben: zuerst das Neue, dann der Vermerk am Alten — nie umgekehrt. */
export async function uebernimmMerkErgebnis(userId: string, e: MerkErgebnis, heuteIso: string): Promise<{ neu: number; ersetzt: number }> {
  let ersetzt = 0;
  for (const d of e.dokumente) await addMemoryEntry(userId, d.text, `plan:Chat ${d.tag}`, d.gesagtAm);
  for (const n of e.neu) {
    // Ein Abbruch zwischen den beiden Schritten laesst zwei Eintraege stehen. Andersherum
    // waere der alte ueberholt und der neue nirgends: genau das Vergessen, um das es geht.
    const id = await addMemoryEntry(userId, n.text, MERK_SOURCE, n.gesagtAm, n);
    if (id) ersetzt += (await markiereErsetzt(userId, n.ueberholt.filter((x) => x !== id), heuteIso, id)).length;
    // «Keine Milliliter mehr» haelt der Code nur als Einstellung ein (R-136), und nur ohne Ende.
    if (!n.gueltigBis) await merkeTextVorliebe(userId, n.text);
  }
  ersetzt += (await markiereErsetzt(userId, e.ueberholt, heuteIso)).length;
  return { neu: e.neu.length + e.dokumente.length, ersetzt };
}

/** Einstellungen, die der Athlet schon einmal gesetzt hat — der Lauf soll sie nicht noch einmal merken. */
function einstellungenText(p: Pick<AthleteProfile, "constraints" | "preferences" | "methodologyPreference" | "trainingSkeleton" | "textVorlieben">, heute: string): string {
  const regeln = regelZeilen(p.trainingSkeleton?.festeRegeln, heute);
  return [
    regeln.length > 0 ? `Feste Regeln:\n${regeln.join("\n")}` : "",
    makroplanBlock(p.trainingSkeleton?.makroplan, heute),
    p.methodologyPreference?.trim() ? `Anweisungen: ${p.methodologyPreference.trim().slice(0, 1500)}` : "",
    p.constraints?.trim() ? `Rahmenbedingungen: ${p.constraints.trim().slice(0, 800)}` : "",
    p.preferences?.trim() ? `Vorlieben: ${p.preferences.trim().slice(0, 800)}` : "",
    vorliebenZeile(p.textVorlieben),
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * Fuer EINEN Athleten, hoechstens einmal am Tag. Liefert eine Zeile fuers Log oder null,
 * wenn nichts zu tun war. Wirft nie: das Gedaechtnis darf die Planpflege nicht kippen.
 */
export async function pflegeGedaechtnis(
  userId: string,
  p: { profil: AthleteProfile; heute: string; jetzt?: Date; frage?: (userId: string, k: MerkKontext) => Promise<unknown> },
): Promise<string | null> {
  try {
    const jetzt = p.jetzt ?? new Date();
    const fenster = new Date(jetzt.getTime() - MERK_TAGE * 86_400_000);
    const zuletzt = await letzterMerkLauf(userId);
    // Fuenf Minuten Ueberlappung: eine Nachricht, die waehrend des letzten Laufs kam, zaehlt noch als neu.
    const seit = zuletzt && zuletzt > fenster ? new Date(zuletzt.getTime() - 5 * 60_000) : fenster;
    const nachrichten = (await getCoachMessageRows(userId, fenster))
      .map((m) => ({ role: m.role, content: ohneCodeMarker(m.content), createdAt: m.createdAt }))
      .filter((m) => m.content.trim().length > 0);
    // Ein "👍" ist keinen Aufruf wert. Ein "ja" schon: es kann den Vorschlag des Coachs bestaetigen.
    if (!nachrichten.some((m) => m.role === "user" && m.createdAt > seit && /\p{L}{2,}/u.test(m.content))) return null;
    // Probezeit, Abo-Pause und beide Notbremsen, wie bei jeder ungefragten Arbeit.
    if (!(await darfProaktiv(userId, "gedaechtnis")).erlaubt) return null;
    if (!(await claimNotification(userId, MERK_ART, p.heute))) return null;
    try {
      const k: MerkKontext = {
        nachrichten,
        seit,
        eintraege: await getMemoryEntries(userId),
        heuteIso: p.heute,
        einstellungen: einstellungenText(p.profil, p.heute),
        regeln: p.profil.trainingSkeleton?.festeRegeln,
        makroplan: p.profil.trainingSkeleton?.makroplan,
        zone: zeitzoneOderZurich(p.profil.timezone),
      };
      const ergebnis = pruefeMerkAntwort(await (p.frage ?? frageMerkModell)(userId, k), k);
      const { neu, ersetzt } = await uebernimmMerkErgebnis(userId, ergebnis, p.heute);
      await confirmNotification(userId, MERK_ART, p.heute);
      // Ohne Inhalte: die Logzeile zaehlt nur.
      return `Merk-Lauf: ${neu} neu, ${ersetzt} ersetzt, ${ergebnis.verworfen.length} verworfen${ergebnis.gemeldet.length ? `, ${ergebnis.gemeldet.length} von Hand eingetragen und deshalb stehen gelassen` : ""}`;
    } catch (err) {
      await releaseNotification(userId, MERK_ART, p.heute).catch(() => {});
      throw err;
    }
  } catch (err) {
    console.error(`pflegeGedaechtnis(${userId}):`, err);
    return null;
  }
}
