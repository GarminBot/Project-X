// Der Coach kann eine Nachricht auf einen spaeteren Zeitpunkt legen.
//
// WAS DAMIT GEHT, was vorher nicht ging: bisher konnte der Coach nur auf drei
// festen Ausloesern schreiben — morgens nach dem Aufwachen, nach einem
// Training, abends zur Ernaehrung. Alles andere musste der Athlet selbst
// anstossen. "Erinnere mich Freitag um 17 Uhr an die Dehnuebungen", "meld dich
// eine Stunde vor dem Start nochmal", "frag mich heute Abend, wie das Knie
// war" — dafuer gab es keinen Weg.
//
// DER TEXT WIRD JETZT GESCHRIEBEN, NICHT BEIM SENDEN ERZEUGT. Das ist eine
// bewusste Entscheidung und hat zwei Gruende: eine Erinnerung ist kein
// Bericht, und ein Modellaufruf je faelliger Nachricht waere ein Kostenposten,
// der mit der Anzahl geplanter Nachrichten waechst. Praktische Folge fuer den
// Coach: was sich bis dahin aendern KANN (der Plan, die Werte), gehoert nicht
// als Behauptung in den Text, sondern als Frage.
//
// Zugestellt wird im bestehenden proaktiven Lauf (lib/proactive.ts) — damit
// erbt diese Funktion Takt, Zustellwege und Budget-Pruefung, statt einen
// zweiten Mechanismus danebenzustellen.

import type Anthropic from "@anthropic-ai/sdk";
import {
  GEPLANT_MAX_OFFEN,
  getAthleteProfile,
  getOffeneNachrichten,
  planeNachricht,
  storniereNachricht,
} from "./repo";
import { currentTimeIn, zeitzoneOderZurich } from "./time";

/**
 * Nachtruhe — dieselben Grenzen wie bei der Rueckmeldung nach dem Training.
 *
 * Eine geplante Nachricht ist die einzige, deren Zeitpunkt frei waehlbar ist;
 * ohne Schranke koennte der Coach eine Erinnerung auf 03:00 legen. Der Athlet
 * darf das ausdruecklich wollen (dafuer gibt es `nachtsErlaubt`), aber nicht
 * versehentlich bekommen.
 */
export const RUHE_AB_STUNDE = 22;
export const RUHE_BIS_STUNDE = 6;

/** Wie weit im Voraus geplant werden darf. */
const MAX_VORLAUF_TAGE = 180;
/** Mindestvorlauf: darunter ist es keine Planung, sondern eine Antwort. */
const MIN_VORLAUF_MINUTEN = 5;

export const SCHEDULE_TOOL: Anthropic.Tool = {
  name: "schedule_message",
  description:
    "Nachricht auf eine Uhrzeit legen: Erinnerung, Nachfrage, Hinweis vor einem Termin. Auch auflisten und zuruecknehmen.",
  input_schema: {
    type: "object",
    properties: {
      operation: {
        type: "string",
        enum: ["plan", "liste", "storno"],
        description: "plan = neue Nachricht einplanen, liste = offene anzeigen, storno = eine zuruecknehmen.",
      },
      zeitpunkt: {
        type: "string",
        description:
          "Bei plan: ORTSZEIT als YYYY-MM-DDTHH:MM. Relative Angaben ('morgen um 7') selbst umrechnen — die Ortszeit steht unter '## Heute'.",
      },
      text: {
        type: "string",
        description:
          "Bei plan: die fertige Nachricht. Sie wird beim Senden NICHT neu geschrieben — also keine Behauptungen ueber Dinge, die sich bis dahin aendern (Plan, Messwerte), sondern eine Frage oder Erinnerung. Auszeichnung wie ueberall (**fett**, __kursiv__, ~~unterstrichen~~), sparsam.",
      },
      anlass: { type: "string", description: "Bei plan: 2-4 Woerter, wofuer sie ist." },
      nachtsErlaubt: {
        type: "boolean",
        description:
          "Nur setzen, wenn der Athlet AUSDRUECKLICH eine Zeit zwischen 22 und 6 Uhr verlangt hat. Sonst weglassen — nachts wird sonst nichts zugestellt.",
      },
      id: { type: "string", description: "Nur bei 'storno': die id aus der Liste." },
    },
    required: ["operation"],
  },
};

export type ScheduleToolInput = {
  operation?: string;
  zeitpunkt?: string;
  text?: string;
  anlass?: string;
  nachtsErlaubt?: boolean;
  id?: string;
};

/**
 * Ortszeit-Angabe des Modells in einen absoluten Zeitpunkt umrechnen.
 *
 * WARUM NICHT `new Date(text)`: das interpretiert "2026-08-15T17:00" als
 * SERVERZEIT, und der Server laeuft auf Vercel in UTC. Ein Athlet in Zurich
 * bekaeme seine 17-Uhr-Erinnerung im Sommer um 19 Uhr. Dieselbe Fehlerklasse,
 * die in diesem Projekt schon die Morgennachricht und den Fallback-Plan
 * getroffen hat.
 *
 * Verfahren: einmal als UTC lesen, den Versatz der Zielzone zu diesem Zeitpunkt
 * bestimmen und gegenrechnen. Der Versatz wird AM ERGEBNIS geprueft, damit die
 * Umstellungstage stimmen.
 */
export function ortszeitZuDate(lokal: string, zone: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{1,2}):(\d{2})$/.exec(lokal.trim());
  if (!m) return null;
  const jahr = Number(m[1]);
  const monat = Number(m[2]);
  const tag = Number(m[3]);
  const stunde = Number(m[4]);
  const minute = Number(m[5]);

  // BEREICHE PRUEFEN, nicht nur die Form. Date.UTC rollt ueber: aus
  // "2026-13-45T99:99" wuerde klaglos der 18.02.2027 — ein Datum, das niemand
  // gemeint hat, und die Erinnerung landet ein halbes Jahr daneben. Das Muster
  // allein reicht also nicht.
  if (monat < 1 || monat > 12 || tag < 1 || tag > 31 || stunde > 23 || minute > 59) return null;

  const alsUtc = Date.UTC(jahr, monat - 1, tag, stunde, minute);
  if (!Number.isFinite(alsUtc)) return null;
  // Ueberlauf am Monatsende abfangen (31. Februar): Date.UTC verschiebt still.
  const probe = new Date(alsUtc);
  if (probe.getUTCMonth() !== monat - 1 || probe.getUTCDate() !== tag) return null;

  const versatz = (zeitpunkt: number): number => {
    const teile = new Intl.DateTimeFormat("en-CA", {
      timeZone: zone,
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hour12: false,
    }).formatToParts(new Date(zeitpunkt));
    const g = (t: string) => Number(teile.find((p) => p.type === t)?.value);
    const alsZone = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour") % 24, g("minute"));
    return alsZone - zeitpunkt;
  };

  // Zweimal: der erste Durchgang schaetzt den Versatz am falschen Zeitpunkt,
  // der zweite korrigiert ihn am tatsaechlichen Ergebnis.
  let ergebnis = alsUtc - versatz(alsUtc);
  ergebnis = alsUtc - versatz(ergebnis);
  const d = new Date(ergebnis);
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatiereOrtszeit(d: Date, zone: string): string {
  return new Intl.DateTimeFormat("de-CH", {
    timeZone: zone, weekday: "short", day: "2-digit", month: "2-digit",
    hour: "2-digit", minute: "2-digit",
  }).format(d);
}

export async function executeScheduleTool(userId: string, input: ScheduleToolInput): Promise<string> {
  const profile = await getAthleteProfile(userId);
  const zone = zeitzoneOderZurich(profile.timezone);
  const op = input.operation ?? "plan";

  if (op === "liste") {
    const offen = await getOffeneNachrichten(userId);
    if (offen.length === 0) return "Es ist gerade keine Nachricht eingeplant.";
    return (
      `${offen.length} geplante Nachricht${offen.length === 1 ? "" : "en"}:\n` +
      offen
        .map((n) => `- [id ${n.id}] ${formatiereOrtszeit(n.sendAt, zone)}${n.anlass ? ` (${n.anlass})` : ""}: ${n.text}`)
        .join("\n")
    );
  }

  if (op === "storno") {
    if (!input.id) return "Fuer 'storno' brauche ich die id aus der Liste.";
    const weg = await storniereNachricht(userId, input.id);
    return weg
      ? "Zurueckgenommen — die Nachricht geht nicht mehr raus."
      : "Dazu gibt es keine offene Nachricht (schon gesendet, schon zurueckgenommen, oder falsche id).";
  }

  // ── plan ────────────────────────────────────────────────────────────────
  if (!input.zeitpunkt) return "Fuer 'plan' brauche ich einen Zeitpunkt im Format YYYY-MM-DDTHH:MM (Ortszeit des Athleten).";
  const text = (input.text ?? "").trim();
  if (!text) return "Fuer 'plan' brauche ich den fertigen Nachrichtentext — er wird beim Senden nicht mehr geschrieben.";
  if (text.length > 700) return "Der Text ist zu lang fuer eine Messenger-Nachricht (max. 700 Zeichen).";

  const wann = ortszeitZuDate(input.zeitpunkt, zone);
  if (!wann) return `"${input.zeitpunkt}" konnte ich nicht lesen. Format: YYYY-MM-DDTHH:MM, z.B. 2026-08-15T17:00.`;

  const jetzt = Date.now();
  const minutenHin = Math.round((wann.getTime() - jetzt) / 60_000);
  if (minutenHin < MIN_VORLAUF_MINUTEN) {
    return `Der Zeitpunkt liegt ${minutenHin < 0 ? "in der Vergangenheit" : "zu nah"} — was jetzt gilt, schreibst du direkt in die Antwort, statt es einzuplanen.`;
  }
  if (minutenHin > MAX_VORLAUF_TAGE * 24 * 60) {
    return `Weiter als ${MAX_VORLAUF_TAGE} Tage im Voraus plane ich nichts ein — bis dahin hat sich zu viel geaendert.`;
  }

  // Nachtruhe: die Stunde in der ORTSZEIT des Athleten pruefen, nicht auf dem
  // Server. Ein Zeitpunkt, den er selbst verlangt hat, ist erlaubt.
  const stunde = Number(
    new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", hour12: false }).format(wann),
  );
  const nachts = stunde >= RUHE_AB_STUNDE || stunde < RUHE_BIS_STUNDE;
  if (nachts && !input.nachtsErlaubt) {
    return `${formatiereOrtszeit(wann, zone)} liegt in der Nachtruhe (${RUHE_AB_STUNDE}-${RUHE_BIS_STUNDE} Uhr). Frag ihn, ob er das wirklich will — dann nochmal mit nachtsErlaubt, sonst leg es auf eine Zeit danach.`;
  }

  const offen = await getOffeneNachrichten(userId);
  if (offen.length >= GEPLANT_MAX_OFFEN) {
    return `Es sind schon ${offen.length} Nachrichten eingeplant — nimm erst eine zurueck ('storno'), bevor du eine neue anlegst.`;
  }
  // HOECHSTENS EINE GEPLANTE NACHRICHT PRO KALENDERTAG.
  //
  // Die Pruefung war frueher "gleicher Text UND weniger als 60 Sekunden
  // Abstand". Das faengt nur den doppelten Aufruf innerhalb EINER Tool-Runde.
  // In Produktion standen am 03.09.2026 fuer denselben Abend zwei Erinnerungen
  // mit derselben Frage — 21:15 und 21:30, an verschiedenen Tagen angelegt.
  //
  // Ein Vergleich ueber `anlass` oder Text loest das NICHT, und das ist der
  // Grund fuer die harte Regel: der Coach formuliert beides jedes Mal neu. Die
  // beiden echten Zeilen hiessen "Fussballtraining RPE-Check" und
  // "Trainingsempfinden Fussball" — dieselbe Absicht, kein gemeinsames Wort an
  // derselben Stelle. Eine Aehnlichkeitsschwelle waere die naheliegende
  // Antwort und die falsche: sie muesste hier so grob eingestellt sein, dass
  // sie auch Unterschiedliches zusammenwirft (die Jaccard-Falle aus der
  // Gedaechtnis-Auswahl, wo 18 verschiedene Eintraege zu einem wurden).
  //
  // Die Tagesgrenze ist ausserdem keine neue Regel, sondern die bestehende:
  // PROAKTIV_WERKZEUG_HINWEIS sagt woertlich "sparsam, hoechstens eine pro
  // Tag". Sie stand nur im Prompt und wurde nicht durchgesetzt.
  const tagVon = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(d);
  const zielTag = tagVon(wann);
  const doppelt = offen.find((n) => tagVon(n.sendAt) === zielTag);
  if (doppelt) {
    return (
      `Fuer diesen Tag steht schon eine Nachricht um ${formatiereOrtszeit(doppelt.sendAt, zone)}` +
      `${doppelt.anlass ? ` (${doppelt.anlass})` : ""}: "${doppelt.text.slice(0, 80)}".` +
      ` Es geht hoechstens eine pro Tag — passt der Inhalt nicht mehr, nimm sie mit 'storno' zurueck und plane neu.` +
      ` Alles andere schreibst du in die Nachricht, die du gerade verfasst.`
    );
  }

  await planeNachricht(userId, wann, text, input.anlass?.trim() || null);
  const jetztOrt = currentTimeIn(zone);
  return (
    `Eingeplant fuer ${formatiereOrtszeit(wann, zone)} (Ortszeit ${zone}, jetzt ist es ${jetztOrt.hour}:${String(jetztOrt.minute).padStart(2, "0")}).` +
    ` Sag ihm, wann er die Nachricht bekommt — und dass er sie jederzeit abbestellen kann.`
  );
}
