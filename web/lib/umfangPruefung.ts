// Geht eine Planaenderung ueber das hinaus, was er verlangt hat (R-148, R-152)? Die Regel steht in
// lib/engines/anfrageUmfang.ts, hier wird geladen, was er eben geschrieben hat, und geantwortet.
//
// Nur im Gespraech: automatische Runden haben ihre eigene Grenze (lib/massnahmeHorizont.ts), und in
// seiner KI-App kennt Sniixx seine Worte nicht. Scheitert das Laden, haelt nichts auf.

import { anfrageUmfang, ausserhalb, ungenannt, type Betroffen, type Umfang } from "./engines/anfrageUmfang";
import { zitatBelegt } from "./festeRegelnPruefung";
import { getCoachMessages } from "./repo";
import type { Weicht } from "./planTausch";
import { STARTWERTE } from "./startwerte";
import { todayIsoZurich } from "./time";

type Gefragt = { umfang: Umfang; seine: string[] };

async function ladeUmfang(userId: string, athletenText: string | undefined): Promise<Gefragt | null> {
  if (athletenText === undefined) return null;
  try {
    const seit = Date.now() - STARTWERTE.gespraech.themaStunden * 3_600_000;
    const verlauf = (await getCoachMessages(userId, 1, 12)).filter((m) => m.createdAt.getTime() >= seit);
    const davor = verlauf.filter((m) => m.role === "user").map((m) => m.content);
    const letzte = verlauf.findLastIndex((m) => m.role === "assistant");
    const coach = verlauf[letzte]?.content ?? null;
    const seither = verlauf.slice(letzte + 1).map((m) => m.content);
    return { umfang: anfrageUmfang({ text: athletenText, davor, seither, coach, heute: todayIsoZurich() }), seine: [...davor, athletenText] };
  } catch (err) {
    console.error(`Umfang der Anfrage: Verlauf von ${userId} nicht ladbar:`, err);
    return null;
  }
}

const NICHTS = "Er hat gesagt, dass du noch nichts änderst. Sag ihm, was du ändern würdest, und warte auf sein Ja.";
const FRAGE = "Er hat gefragt, nicht verlangt. Beantworte zuerst seine Frage. Passt am Plan etwas nicht, nenn ihm die Änderung und frag, ob du sie eintragen sollst.";

/**
 * Was die Pruefung von einer Operation braucht. `einheiten`: was dort steht und was neu käme.
 * `weicht`: Einheiten, die ihren Tag fuer eine andere hergeben muessten (`verdraengt`).
 */
export type GeplanteAenderung = {
  date: string;
  toDate?: string | null;
  einheiten: readonly Betroffen[];
  weicht?: readonly Weicht<Betroffen>[];
  vomCoach: boolean;
  aufWunsch?: string | null;
};

/** Zuerst die Frage: der Coach sagt ihm, was dort steht und was damit geschaehe. */
const zuerstFragen = (weicht: readonly Weicht<Betroffen>[]): string =>
  `Nichts geändert: ${weicht.map((w) => `"${w.zeile.title}" (${w.zeile.date}) müsste für "${w.durch.title}" weichen und ${w.nach ? `käme auf den ${w.nach}` : "fiele weg"}`).join("; ")}. Davon hat er nicht gesprochen. Sag ihm, was dort steht und was damit geschehen würde, und frag, ob er das will oder was sonst damit werden soll.`;

/** Warum diese Aenderung nicht geschrieben wird, oder null. Einmal je Werkzeug-Aufruf laden. */
export async function umfangsWaechter(userId: string, athletenText: string | undefined): Promise<(a: GeplanteAenderung) => string | null> {
  const gefragt = await ladeUmfang(userId, athletenText);
  if (!gefragt) return () => null;
  const { umfang, seine } = gefragt;
  return (a) => {
    if (umfang.nichts || umfang.frage) return `Nichts geändert für ${a.date}. ${umfang.nichts ? NICHTS : FRAGE}`;
    const offen = ungenannt(umfang, a.weicht ?? [], todayIsoZurich());
    if (offen.length > 0) return zuerstFragen(offen);
    if (a.aufWunsch && zitatBelegt(a.aufWunsch, seine)) return null;
    const titel = a.einheiten[0]?.title ? ` ("${a.einheiten[0].title}")` : "";
    if (ausserhalb(umfang, [a.date, ...(a.toDate ? [a.toDate] : [])], a.einheiten)) {
      return `Nichts geändert für ${a.date}${titel}: danach hat er nicht gefragt. Ist es eine Folge seiner Bitte, nenn ihm die Änderung mit dem Grund und warte auf sein Ja.`;
    }
    // Der eigene Umbau in einem Gespraech, in dem er von keiner Einheit sprach.
    if (a.vomCoach && !umfang.ganz && !umfang.nur) {
      return `Nichts geändert für ${a.date}${titel}: vereinbart=false heisst, dass er es nicht verlangt hat. Nenn ihm die Änderung mit dem Grund und warte auf sein Ja. Hat er genau das verlangt, lass vereinbart weg.`;
    }
    return null;
  };
}

/** Ein Neuaufbau schreibt jeden Tag neu: nicht, wenn er von einzelnen Einheiten spricht. */
export async function neuaufbauZuViel(userId: string, athletenText: string | undefined): Promise<string | null> {
  const umfang = (await ladeUmfang(userId, athletenText))?.umfang;
  if (umfang?.nichts || umfang?.frage) return `Abgelehnt, es wurde nichts geändert. ${umfang.nichts ? NICHTS : FRAGE}`;
  return umfang?.nur
    ? "Abgelehnt, es wurde nichts geändert: er spricht von einzelnen Tagen oder Einheiten, ein Neuaufbau schreibt jeden Tag neu. Nimm edit_planned_workouts und ändere nur, was er verlangt hat. Will er den ganzen Plan neu, frag ihn."
    : null;
}
