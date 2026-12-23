/**
 * Das stehende Protokoll: derselbe Tag wie die Achse, um 90 Grad gedreht.
 *
 * DER UNTERSCHIED ZU EINEM CHATVERLAUF: hier stehen nicht nur die Nachrichten
 * des Coachs, sondern auch das, was DAZWISCHEN passiert ist — die Nacht, ein
 * belegter Vormittag, vier ruhige Stunden, eine aufgezeichnete Einheit. Die
 * Abstaende kommen aus der tatsaechlichen Dauer, nicht aus dem uebrigen Platz.
 *
 * NICHTS WIRD ERFUNDEN: jeder Eintrag hat eine Quelle. Die Luecken kommen aus
 * derselben Rechnung wie die Achse, die Nachrichten aus coach_messages, die
 * Einheiten aus Plan und Aktivitaeten. Wo eine Uhrzeit fehlt, steht sie auch
 * hier nicht.
 */

import { leseMarker } from "@/lib/chatMarker";
import type { Achse } from "@/lib/tagesachse";
import { dauerText, uhrzeit } from "@/lib/zeitformat";

export type ProtokollEintrag =
  /** Eine nuechterne Systemzeile: was das Geraet oder der Sync getan hat. */
  | { typ: "notiz"; zeit: number | null; text: string }
  /** Eine Strecke, in der nichts passiert ist — mit ihrer Dauer. */
  | { typ: "luecke"; zeit: number; label: string; text?: string }
  /** Eine Nachricht, vom Coach oder vom Athleten. */
  | { typ: "nachricht"; zeit: number; von: "coach" | "du"; text: string }
  /** Eine Einheit: absolviert oder noch offen. */
  | { typ: "einheit"; zeit: number; unscharf: boolean; titel: string; zeile: string; offen: boolean }
  /** Der Trennstrich zwischen dem, was war, und dem, was kommt. */
  | { typ: "jetzt"; zeit: number };

export type ProtokollNachricht = { rolle: string; text: string; std: number };

export function baueProtokoll(achse: Achse, nachrichten: ProtokollNachricht[]): ProtokollEintrag[] {
  const e: ProtokollEintrag[] = [];

  if (achse.nachtBis != null) {
    e.push({ typ: "notiz", zeit: achse.nachtBis, text: `nacht bis ${uhrzeit(achse.nachtBis)}${achse.nachtNennung ? ` · ${achse.nachtNennung}` : ""}` });
  }

  for (const b of achse.bloecke) {
    if (b.art === "belegt") {
      e.push({
        typ: "luecke",
        zeit: b.von,
        label: `${dauerText((b.bis - b.von) * 60)} belegt`,
        text: b.titel,
      });
      continue;
    }
    // Ein abgesagter Termin ist nicht mehr offen — er steht im Protokoll, aber
    // als das, was er ist. Ohne diese Zeile stand dort "2 Std, geplant."
    // neben einem Block, der auf der Achse durchgestrichen ist.
    const abgesagt = b.abgesagt === true;
    const offen = b.art === "geplant" && !abgesagt;
    e.push({
      typ: "einheit",
      zeit: b.von,
      unscharf: b.unscharf === true,
      titel: b.titel,
      zeile: abgesagt
        ? `${dauerText((b.bis - b.von) * 60)}, abgesagt.`
        : offen
        ? // Wo der Plan nichts ueber die Uhrzeit sagt, sagt das Protokoll es
          // auch nicht. "Noch offen" ist ehrlicher als eine erfundene Zeit.
          b.unscharf
          ? "Zeitpunkt noch offen."
          : `${dauerText((b.bis - b.von) * 60)}, geplant.`
        : `${dauerText((b.bis - b.von) * 60)}, aufgezeichnet${b.nennung ? ` mit ${b.nennung}` : ""}.`,
      offen,
    });
  }

  for (const s of achse.stille) {
    e.push({ typ: "luecke", zeit: s.von, label: s.label, text: "Nichts, was dich betrifft." });
  }

  for (const n of nachrichten) {
    const von = n.rolle === "user" ? "du" : "coach";
    // Skala, Knoepfe und Quelle haengen als Marker am gespeicherten Text. Bis
    // zum 23.12.2026 standen sie hier roh da ("[[rpe: 3f2a…]]").
    const text = von === "coach" ? leseMarker(n.text).text : n.text;
    if (text) e.push({ typ: "nachricht", zeit: n.std, von, text });
  }

  if (achse.jetzt != null) e.push({ typ: "jetzt", zeit: achse.jetzt });

  // Bei gleicher Uhrzeit zuerst die Lage, dann das Gesagte: eine Nachricht
  // bezieht sich auf das, was gerade passiert ist, nicht umgekehrt.
  const rang = (x: ProtokollEintrag) =>
    x.typ === "notiz" ? 0 : x.typ === "luecke" ? 1 : x.typ === "einheit" ? 2 : x.typ === "jetzt" ? 3 : 4;
  return e.sort((a, b) => (a.zeit ?? 0) - (b.zeit ?? 0) || rang(a) - rang(b));
}
