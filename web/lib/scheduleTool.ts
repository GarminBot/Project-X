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
//
// WIEDERKEHREND seit dem 31.10.2026 (`wiederholen`, lib/wiederholung.ts):
// "erinnere mich jeden Tag vor dem Mittagessen" ist eine Serie im Code, nicht
// eine Bitte an das Modell, jeden Morgen daran zu denken. Offen ist immer nur
// der naechste Termin; 'storno' beendet die Serie, mit nurDiesen faellt nur
// ein Termin aus.

import { randomUUID } from "node:crypto";
import type Anthropic from "@anthropic-ai/sdk";
import {
  GEPLANT_MAX_OFFEN,
  entfalleNachricht,
  getAthleteProfile,
  getOffeneNachrichten,
  planeNachrichtGeprueft,
  storniereNachricht,
  type GeplanteNachricht,
} from "./repo";
import { nurEineFrage } from "./engines/fragen";
import { fragtNachZweiZahlen } from "./engines/gespraechsFaden";
import { currentTimeIn, ortszeitZuDate, zeitzoneOderZurich } from "./time";
import { beschreibeWiederholung, ersterTermin, leseWiederholung, ortsUhrzeit, terminAm } from "./wiederholung";

/**
 * Nachtruhe, 22 bis 6 Uhr Ortszeit. Bis zum 20.12.2026 galt sie auch fuer die
 * Rueckmeldung nach dem Training; die kommt seither immer (lib/sync.ts,
 * "KEINE NACHTRUHE"). Fuer geplante Nachrichten bleibt sie.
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
/** Wie viele Serien hoechstens laufen — Sabrina braucht zwei (Mittag, Abend). */
export const SERIEN_MAX = 4;
/**
 * Mindestabstand zum Termin einer Serie am selben Tag, und zwischen zwei
 * Serien an denselben Wochentagen. Zwei Erinnerungen in derselben Stunde sind
 * fast immer dieselbe: der Morgengruss legte Sabrina an 6 von 17 Tagen eine
 * Mittags-Erinnerung an. Mit drei Stunden bliebe neben ihren zwei Serien
 * (11:55, 18:55) am Nachmittag nur eine Stunde frei.
 */
export const SERIE_ABSTAND_MIN = 120;

export const SCHEDULE_TOOL: Anthropic.Tool = {
  name: "schedule_message",
  description:
    "Nachricht auf eine Uhrzeit legen: Erinnerung, Nachfrage, Hinweis vor einem Termin — einmalig oder wiederkehrend. Auch auflisten und zuruecknehmen.",
  input_schema: {
    type: "object",
    properties: {
      operation: {
        type: "string",
        enum: ["plan", "liste", "storno"],
        description:
          "plan = neue Nachricht einplanen, liste = offene anzeigen, storno = eine zuruecknehmen (bei einer wiederkehrenden: die ganze Serie).",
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
      wiederholen: {
        type: "string",
        description:
          "Nur bei plan, und nur wenn der Athlet AUSDRUECKLICH eine wiederkehrende Nachricht will ('jeden Tag', 'immer dienstags'): " +
          "'taeglich', 'werktags', 'wochenende' oder Wochentage wie 'Mo,Mi,Fr' bzw. 'Mo-Fr'. zeitpunkt ist dann der erste Termin; " +
          "danach kommt sie an diesen Tagen zur selben Uhrzeit, bis sie mit storno beendet wird.",
      },
      id: { type: "string", description: "Nur bei 'storno': die id aus der Liste." },
      nurDiesen: {
        type: "boolean",
        description:
          "Nur bei storno einer wiederkehrenden: true = nur diesen Termin auslassen, die Serie laeuft weiter. Ohne = die ganze Serie beenden.",
      },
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
  wiederholen?: string | string[];
  id?: string;
  nurDiesen?: boolean;
};

// ortszeitZuDate wohnt seit dem 31.10.2026 in lib/time.ts: die Folgetermine
// wiederkehrender Nachrichten (lib/wiederholung.ts) brauchen sie, und ein Import
// aus diesem Werkzeug waere ueber lib/repo.ts ein Kreis. Hier weiter
// exportiert, damit bestehende Importe (memoryTool, Tests) bleiben.
export { ortszeitZuDate };

function formatiereOrtszeit(d: Date, zone: string): string {
  return new Intl.DateTimeFormat("de-CH", {
    timeZone: zone, weekday: "short", day: "2-digit", month: "2-digit",
    hour: "2-digit", minute: "2-digit",
  }).format(d);
}

/** "taeglich um 11:55" — so heisst eine Serie in Liste, Absage und Bestaetigung. */
function serieText(n: Pick<GeplanteNachricht, "sendAt" | "wiederholung">, zone: string): string {
  return n.wiederholung ? `${beschreibeWiederholung(n.wiederholung.tage)} um ${ortsUhrzeit(n.sendAt, zone)}` : "";
}

function minutenAmTag(d: Date, zone: string): number {
  const [h, m] = ortsUhrzeit(d, zone).split(":").map(Number);
  return h * 60 + m;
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
        .map(
          (n) =>
            `- [id ${n.id}] ${formatiereOrtszeit(n.sendAt, zone)}${n.anlass ? ` (${n.anlass})` : ""}` +
            `${n.wiederholung ? `, wiederkehrend ${serieText(n, zone)}` : ""}: ${n.text}`,
        )
        .join("\n")
    );
  }

  if (op === "storno") {
    if (!input.id) return "Fuer 'storno' brauche ich die id aus der Liste.";
    const keine = "Dazu gibt es keine offene Nachricht (schon gesendet, schon zurueckgenommen, oder falsche id).";
    const n = (await getOffeneNachrichten(userId)).find((o) => o.id === input.id);
    if (!n) return keine;
    if (n.wiederholung && input.nurDiesen) {
      const r = await entfalleNachricht(userId, n.id);
      if (!r) return keine;
      return (
        `Nur dieser Termin (${formatiereOrtszeit(n.sendAt, zone)}) entfaellt — die Serie ${serieText(n, zone)} laeuft weiter` +
        `${r.folgt ? `, naechster Termin ${formatiereOrtszeit(r.folgt, zone)}` : ""}.`
      );
    }
    if (!(await storniereNachricht(userId, n.id))) return keine;
    return n.wiederholung
      ? `Beendet — die wiederkehrende Nachricht ${serieText(n, zone)}${n.anlass ? ` (${n.anlass})` : ""} kommt nicht mehr.`
      : "Zurueckgenommen — die Nachricht geht nicht mehr raus.";
  }

  // ── plan ────────────────────────────────────────────────────────────────
  if (!input.zeitpunkt) return "Fuer 'plan' brauche ich einen Zeitpunkt im Format YYYY-MM-DDTHH:MM (Ortszeit des Athleten).";
  const roh = (input.text ?? "").trim();
  if (!roh) return "Fuer 'plan' brauche ich den fertigen Nachrichtentext — er wird beim Senden nicht mehr geschrieben.";
  // Anstrengung und Beschwerde in einer Nachricht: eine Zahl als Antwort gehoert dann zu keinem sicher
  // (R-140). Die Beschwerde bleibt, nach der Anstrengung fragt ohnehin die Rueckmeldung nach dem Training.
  const text = fragtNachZweiZahlen(roh) ? nurEineFrage(roh) : roh;
  const gekuerzt = text === roh ? "" : ` Gespeichert mit EINER Frage: «${text}» Nach der Anstrengung fragt die Rueckmeldung nach dem Training.`;
  if (text.length > 700) return "Der Text ist zu lang fuer eine Messenger-Nachricht (max. 700 Zeichen).";

  const tage = leseWiederholung(input.wiederholen);
  if (tage === "ungueltig") {
    return `"wiederholen" konnte ich nicht lesen (${JSON.stringify(input.wiederholen)}). Erlaubt: "taeglich", "werktags", "wochenende" oder Wochentage wie "Mo,Mi,Fr" bzw. "Mo-Fr".`;
  }

  const gewuenscht = ortszeitZuDate(input.zeitpunkt, zone);
  if (!gewuenscht) return `"${input.zeitpunkt}" konnte ich nicht lesen. Format: YYYY-MM-DDTHH:MM, z.B. 2026-08-15T17:00.`;
  // Bei einer Serie ist der erste Termin der naechste passende Tag ab dem
  // genannten Zeitpunkt ("jeden Mo und Do um 7", eingeplant an einem Dienstag).
  const wann = tage ? ersterTermin(gewuenscht, tage, zone) : gewuenscht;
  if (!wann) return "Fuer diese Wochentage finde ich keinen Termin.";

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

  const tagVon = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(d);
  const zielTag = tagVon(wann);
  const zitat = (n: GeplanteNachricht) => `${n.anlass ? ` (${n.anlass})` : ""}: "${n.text.slice(0, 80)}"`;

  // Geprueft UNTER der Sperre je Athlet (planeNachrichtGeprueft): am 12.10.2026
  // kamen zwei Aufrufe aus demselben Zug gleichzeitig an der Tagesgrenze vorbei
  // — beide lasen "noch nichts eingeplant", beide schrieben.
  const pruefe = (offen: GeplanteNachricht[]): string | null => {
    if (offen.length >= GEPLANT_MAX_OFFEN) {
      return `Es sind schon ${offen.length} Nachrichten eingeplant — nimm erst eine zurueck ('storno'), bevor du eine neue anlegst.`;
    }
    const serien = offen.filter((n) => n.wiederholung);
    if (tage) {
      if (serien.length >= SERIEN_MAX) {
        return `Es laufen schon ${serien.length} wiederkehrende Nachrichten — mehr plane ich nicht. Beende erst eine mit 'storno'.`;
      }
      // Zwei Serien an denselben Tagen in derselben Gegend des Tages sind
      // dieselbe Erinnerung zweimal. Einmalige zaehlen hier nicht mit: sie
      // kommen einmal, die Serie danach weiter.
      const nah = serien.find(
        (n) =>
          n.wiederholung!.tage.some((t) => tage.includes(t)) &&
          Math.abs(minutenAmTag(n.sendAt, zone) - minutenAmTag(wann, zone)) < SERIE_ABSTAND_MIN,
      );
      if (nah) {
        return (
          `Es laeuft schon eine wiederkehrende Nachricht ${serieText(nah, zone)}${zitat(nah)}.` +
          ` Zwei Serien brauchen an denselben Tagen mindestens ${SERIE_ABSTAND_MIN / 60} Stunden Abstand — passt die alte nicht mehr, beende sie mit 'storno' und plane neu.`
        );
      }
      return null;
    }
    // HOECHSTENS EINE EINMALIGE GEPLANTE NACHRICHT PRO KALENDERTAG.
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
    // Tag". Sie stand nur im Prompt und wurde nicht durchgesetzt. Serien zaehlen
    // dabei nicht mit — sonst ginge neben "taeglich" nie mehr eine —, an ihren
    // Terminen gilt dafuer der Abstand.
    const doppelt = offen.find((n) => !n.wiederholung && tagVon(n.sendAt) === zielTag);
    if (doppelt) {
      return (
        `Fuer diesen Tag steht schon eine Nachricht um ${formatiereOrtszeit(doppelt.sendAt, zone)}${zitat(doppelt)}.` +
        ` Es geht hoechstens eine pro Tag — passt der Inhalt nicht mehr, nimm sie mit 'storno' zurueck und plane neu.` +
        ` Alles andere schreibst du in die Nachricht, die du gerade verfasst.`
      );
    }
    for (const n of serien) {
      const t = terminAm(n, zielTag, zone);
      if (t && Math.abs(t.getTime() - wann.getTime()) < SERIE_ABSTAND_MIN * 60_000) {
        return (
          `An diesem Tag kommt um ${ortsUhrzeit(t, zone)} schon die wiederkehrende Nachricht${zitat(n)}.` +
          ` Ist es dieselbe Erinnerung, plane nichts; sonst leg sie mindestens ${SERIE_ABSTAND_MIN / 60} Stunden davon weg.`
        );
      }
    }
    return null;
  };

  const wiederholung = tage ? { tage, kette: randomUUID() } : null;
  const r = await planeNachrichtGeprueft(userId, { sendAt: wann, text, anlass: input.anlass?.trim() || null, wiederholung }, pruefe);
  if ("grund" in r) return r.grund;

  const jetztOrt = currentTimeIn(zone);
  const jetztText = `Ortszeit ${zone}, jetzt ist es ${jetztOrt.hour}:${String(jetztOrt.minute).padStart(2, "0")}`;
  if (wiederholung) {
    return (
      `Eingeplant: ${serieText({ sendAt: wann, wiederholung }, zone)}, zuerst ${formatiereOrtszeit(wann, zone)} (${jetztText}).` +
      ` Sie kommt, bis sie mit 'storno' beendet wird — sag ihm, wann sie kommt, und dass er sie jederzeit abbestellen kann.${gekuerzt}`
    );
  }
  return (
    `Eingeplant fuer ${formatiereOrtszeit(wann, zone)} (${jetztText}).` +
    ` Sag ihm, wann er die Nachricht bekommt — und dass er sie jederzeit abbestellen kann.${gekuerzt}`
  );
}
