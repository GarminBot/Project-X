// Coach-Werkzeug: eine Beschwerde melden, nachfuehren, abschliessen.
//
// Schmerz, eine Verletzung oder ein Warnzeichen, das der Athlet im Chat nennt,
// gehoert in die Struktur (athlete_profiles.beschwerden), nicht ins Gedaechtnis:
// nur von dort sperrt der Code Planzeilen und stoesst die Neuplanung an. Bis zum
// 15.11.2026 wies der Prompt den Coach an, Beschwerden "samt Verlauf" zu MERKEN —
// genau das tat er bei einer Wadenverletzung, und der Plan lief weiter mit
// Intervallen und einem Long Run (lib/beschwerden.ts, Anlass).
//
// Die Regeln stehen in lib/beschwerden.ts (rein), das Schreiben in
// lib/beschwerdenAblauf.ts. Hier nur: Eingabe annehmen, anwenden, zurueckmelden —
// so, dass die Antwort an den Athleten sagen kann, was jetzt im Plan steht.

import type Anthropic from "@anthropic-ai/sdk";
import { revalidatePath } from "next/cache";
import { aendereBeschwerden, getOffeneNachrichten, getRaces } from "./repo";
import {
  BESCHWERDE_SPORTARTEN,
  LOCKER_MINDESTENS_TAGE,
  SCHMERZ_GRENZE,
  TEST_NACH_ABSCHLUSS_TAGE,
  beinSperre,
  beschwerdenHinweise,
  kraftSatz,
  rueckfallText,
  rueckkehrSaetze,
  sperreAus,
  tagKurz,
  wannHart,
  wendeMeldungAn,
  type BeschwerdeEingabe,
  type MeldeErgebnis,
} from "./beschwerden";
import { abklaerungTage } from "./beschwerdeRueckkehr";
import { laengsterLaufVor, setzeSperreDurch } from "./beschwerdenAblauf";
import { shiftIsoDate, todayIsoZurich, zonenTeile } from "./time";

export type InjuryToolInput = BeschwerdeEingabe;

export const INJURY_TOOL: Anthropic.Tool = {
  name: "manage_injury",
  description:
    "Schmerz, Verletzung, Beschwerde oder Warnzeichen (Atemnot, Brustschmerz, Herzstolpern, Schwindel) melden, nachfuehren und abschliessen — " +
    "der Plan folgt NUR diesem Eintrag: gesperrte Einheiten werden sofort ersetzt und der Plan angepasst. " +
    "Auch fuer 'Wade zwickt', 'Knie tut weh', 'Zerrung', 'kann nicht laufen', 'wieder schmerzfrei'.",
  input_schema: {
    type: "object",
    properties: {
      action: {
        type: "string",
        enum: ["report", "update", "close"],
        description:
          "report: neue Beschwerde. update: neuer Stand zu einer offenen (besser, schlechter, Alltag wieder schmerzfrei), oder abgeklaert zu einer, die auf die Abklaerung wartet. close: vorbei — bei Schmerz erst nach der Stufe 'locker' und einer schmerzfreien Woche.",
      },
      id: { type: "string", description: "Kennung der Beschwerde aus '## Beschwerden' (bei update/close; weglassen, wenn nur eine offen ist)." },
      art: {
        type: "string",
        enum: ["schmerz", "warnzeichen"],
        description:
          "schmerz (Vorgabe): Muskel, Sehne, Gelenk, Knochen. warnzeichen: Atemnot, Brustschmerz oder -druck, Herzstolpern, Schwindel oder Ohnmacht bei Belastung — sperrt harte Einheiten und Tests in JEDER Sportart, bis es aerztlich abgeklaert oder eindeutig abgeklungen ist.",
      },
      ort: {
        type: "string",
        description: "Wo oder was, in SEINEN Worten: 'linke Wade', 'rechtes Knie aussen', 'Atemnot beim Treppensteigen'. Keine Diagnose ('Zerrung', 'Entzuendung') — ausser eine Fachperson hat sie gestellt.",
      },
      sportarten: {
        type: "array",
        items: { type: "string", enum: [...BESCHWERDE_SPORTARTEN] },
        description:
          "Welche Sportarten die Stelle belastet (bei art schmerz). Laufen zieht Fussball mit. Bei update kommen sie DAZU, weg faellt keine. Kraft ist hier keine Sportart: an den Beinen und bei einem Warnzeichen regelt die Sperre die Krafteinheiten selbst (in der Pause ohne Beine, in «nur locker» leichte Beinkraft); bei anderen Stellen passt du die Uebungen an.",
      },
      sportartenFrei: {
        type: "array",
        items: { type: "string", enum: [...BESCHWERDE_SPORTARTEN] },
        description: "Nur bei update: Sportarten, die die Stelle doch NICHT belastet (er hat sie schmerzfrei gemacht). Braucht grund.",
      },
      stufe: {
        type: "string",
        enum: ["pause", "locker", "beobachten"],
        description:
          `Weglassen, wenn du die Angaben unten mitgibst — dann rechnet der Code. pause: keine Belastung in den Sportarten, auch nicht locker (Schmerz ueber ${SCHMERZ_GRENZE}/10, am Morgen danach schlechter, oder schon Gehen tut weh; setz sie direkt, wenn er die Sportart gerade nicht ausueben kann). ` +
          `locker: Sportart erlaubt, aber nur Grundlage, kein Test (der Wiedereinstieg). beobachten: nichts gesperrt (Schmerz hoechstens ${SCHMERZ_GRENZE}/10 UND Alltag schmerzfrei). Strenger als die Angaben geht immer, lockerer nie.`,
      },
      schmerzBelastung: { type: "integer", minimum: 0, maximum: 10, description: "Schmerz bei Belastung, 0–10, wie ER ihn nennt. Nicht schaetzen: fragen." },
      morgenDanach: { type: "string", enum: ["besser", "gleich", "schlechter"], description: "Am Morgen nach der Belastung gegenueber dem Vortag." },
      alltagSchmerzfrei: { type: "boolean", description: "Ist Gehen und Treppensteigen im Alltag schmerzfrei? false, sobald es beim Gehen zieht oder schmerzt." },
      belastungstestSchmerzfrei: {
        type: "boolean",
        description: "Ein einfacher Test auf dem betroffenen Bein oder Arm, schmerzfrei: zehnmal einbeinig huepfen, zehn Zehenstaende, zehn Kniebeugen. Braucht es fuer den Schritt von pause zu locker.",
      },
      seit: { type: "string", description: "YYYY-MM-DD, wann es begann (bei report). Ohne Angabe heute." },
      notiz: { type: "string", description: "Ein Satz in seinen Worten: was passiert ist, wobei es schmerzt. Keine Diagnose." },
      grund: {
        type: "string",
        description:
          "Ein Satz in seinen Worten. Bei close: warum vorbei ('seit einer Woche schmerzfrei gelaufen'). Pflicht bei einem Warnzeichen, das du schliesst oder lockerst (aerztlich abgeklaert — mit welchem Ergebnis, oder seit wann keine Zeichen mehr), bei sportartenFrei und bei abgeklaert (bei wem, was kam heraus).",
      },
      abgeklaert: {
        type: "boolean",
        description:
          "Nur true, wenn ER sagt, dass eine Fachperson (Aerztin, Arzt, Physiotherapie) die Stelle angesehen hat; braucht grund. Gibt nach dem zweiten Rueckfall innert acht Wochen die Intensitaet wieder frei. Ein schmerzfreier Belastungstest ist keine Abklaerung.",
      },
    },
    required: ["action"],
    additionalProperties: false,
  },
};

const STUFE_TEXT: Record<string, string> = { pause: "PAUSE", locker: "NUR LOCKER", beobachten: "BEOBACHTEN" };

/** Wettkaempfe in den naechsten vier Wochen — die sagt der Athlet ab, nicht der Code. */
async function rennenInSicht(userId: string, heute: string): Promise<string[]> {
  try {
    const bis = shiftIsoDate(heute, 28);
    return (await getRaces(userId))
      .filter((r) => (r.kind ?? "wettkampf") !== "trainingslager" && r.date >= heute && r.date <= bis)
      .map((r) => `${r.date} «${r.name}» (${r.priority})`);
  } catch {
    return [];
  }
}

/** Offene geplante Nachrichten — eine, die vor der Meldung geschrieben wurde, kann jetzt falsch sein. */
async function offeneNachrichtenText(userId: string): Promise<string> {
  try {
    const offen = (await getOffeneNachrichten(userId)).slice(0, 4);
    if (offen.length === 0) return "";
    const zeilen = offen.map((n) => {
      const z = zonenTeile(n.sendAt.getTime(), "Europe/Zurich");
      const hh = String(Math.floor(z.minuten / 60)).padStart(2, "0");
      const mm = String(z.minuten % 60).padStart(2, "0");
      return `[${n.id.slice(0, 8)}] ${z.iso} ${hh}:${mm}: «${n.text.replace(/\s+/g, " ").slice(0, 140)}»`;
    });
    return (
      `Offene geplante Nachrichten — ihr Text steht fest und wird so verschickt. Passt eine nicht mehr zum neuen Stand, nimm sie zurück (schedule_message storno) und plan sie neu:\n` +
      zeilen.map((z) => `- ${z}`).join("\n")
    );
  } catch {
    return "";
  }
}

export async function executeInjuryTool(userId: string, input: InjuryToolInput): Promise<string> {
  const heute = todayIsoZurich();
  // Vor der Transaktion geladen: der Stand, zu dem der Wiederaufbau zurueckfuehrt.
  const laengster = input?.action === "close" ? undefined : await laengsterLaufVor(userId);
  const ergebnis = await aendereBeschwerden<MeldeErgebnis>(userId, (alt) => {
    const r = wendeMeldungAn(alt, input ?? {}, heute, new Date(), Math.random, { laengsterLaufVor: laengster });
    return { liste: r.ok ? r.liste : null, ergebnis: r };
  });
  if (!ergebnis) return "Kein Profil gefunden — NICHT gespeichert.";
  if (!ergebnis.ok) return ergebnis.grund;

  const b = ergebnis.eintrag;
  const teile: string[] = [];

  // Der Plan folgt sofort: erst die Zeilen im Code, dann die Planung im Hintergrund.
  let ersetzt: string[] = [];
  let fest: { date: string; title: string; grund: string }[] = [];
  let heuteGemacht: { date: string; title: string }[] = [];
  if (ergebnis.sperreGeaendert) {
    const lauf = await setzeSperreDurch(userId, { heute });
    ersetzt = lauf.ersetzt;
    fest = lauf.fest;
    heuteGemacht = lauf.heuteGemacht;
    try {
      // Dynamisch: lib/plan.ts erreicht ueber den Neuaufbau die Werkzeug-Kette.
      const { deferPlanRegeneration, deferUmplanung } = await import("./plan");
      // Neu oder strenger: die laufende Woche. Abgeschlossen: die Sportart kommt zurueck, das ist der ganze Plan.
      if (ergebnis.abgeschlossen) deferPlanRegeneration(userId, `Beschwerde «${b.ort}»: abgeschlossen`);
      else deferUmplanung(userId, `Beschwerde «${b.ort}»: ${b.stufe}`);
    } catch (err) {
      // Ausserhalb einer Anfrage (Skript, Test) gibt es keinen Anstoss — die
      // Planpflege holt ihn nach (planRefreshNeed, "Beschwerde geändert").
      console.error(`manage_injury ${userId}: Neuaufbau nicht anstossbar, die Planpflege holt ihn nach:`, err);
    }
    try {
      revalidatePath("/plan");
      revalidatePath("/");
    } catch {
      /* ausserhalb einer Anfrage */
    }
  }

  // Was nach der Beschwerde noch gilt: Wiederaufbau, offene Abklaerung, Sperrliste.
  const danach = rueckkehrSaetze(ergebnis.liste, b.id, heute);
  if (ergebnis.abgeklaert) {
    teile.push(`Abklärung bestätigt: «${b.ort}» (${b.id}) — ${b.abgeklaertText}. Die Intensität wartet nicht mehr auf eine Fachperson.`);
    if (danach.length > 0) teile.push(`Weiter gilt:\n${danach.join("\n")}`);
    teile.push(
      "Hat die Fachperson etwas verboten oder empfohlen, geht das vor: halte es fest. Der Plan wird im Hintergrund angepasst und steht in ein paar Minuten unter «Plan» — nenn keine Einheiten, die es noch nicht gibt.",
    );
  } else if (ergebnis.abgeschlossen) {
    teile.push(`Beschwerde abgeschlossen: «${b.ort}» (${b.id})${b.endeGrund ? ` — ${b.endeGrund}` : ""}.`);
    if (danach.length > 0) teile.push(`Das gilt noch weiter, sag es ihm einmal klar, mit dem Datum oder der Bedingung, die es beendet:\n${danach.join("\n")}`);
    else if (b.testAb) teile.push(`Intensität ist in den betroffenen Sportarten wieder planbar; ein Test frühestens ab ${b.testAb} (${TEST_NACH_ABSCHLUSS_TAGE} Tage mit Intensität zuerst).`);
    teile.push("Der Plan wird im Hintergrund neu aufgebaut. Sag ihm, dass die Beschwerde abgeschlossen ist und der neue Plan in ein paar Minuten unter «Plan» steht — nenn keine Einheiten, die es noch nicht gibt.");
  } else {
    const sport = b.art === "warnzeichen" ? "alle Sportarten" : b.sportarten.join(", ") || "noch keine Sportart";
    teile.push(`Beschwerde gespeichert: «${b.ort}» (${b.id}), ${STUFE_TEXT[b.stufe]} für ${sport}${ergebnis.vorher && ergebnis.vorher.stufe !== b.stufe ? ` (vorher ${STUFE_TEXT[ergebnis.vorher.stufe]})` : ""}.`);
    if (b.art === "warnzeichen") {
      teile.push(
        "Empfiehl in DIESER Antwort ausdrücklich die ärztliche Abklärung — auch wenn er abwiegelt. Bis dahin keine harte Einheit und kein Maximaltest. " +
          "Steht ein Pflichttermin an, den Dritte vorgeben (Kader, Verein, Schule), streichst und verschiebst du ihn nicht: er meldet das Zeichen vor der Belastung der Betreuung vor Ort.",
      );
    } else if (b.stufe === "pause") {
      teile.push(
        "Sag ihm klar: keine Belastung in dieser Sportart, auch nicht locker und kein Probelauf, bis Gehen UND ein einfacher Belastungstest (zehnmal einbeinig hüpfen) schmerzfrei sind. " +
          `Dann meldest du es (action update) und es gilt «nur locker»: ${wannHart(b)}, Tests danach. Keine Diagnose, keine Heilungsdauer. ${kraftSatz(b)}`,
      );
      // Was der Code ersetzt, sind harte Einheiten (nicht Kraft, nicht der Text einer
      // lockeren Zeile): der Rest ist ein Auftrag an den Coach, kein Versprechen (Pruefer, 16.11.2026).
      const beineNoch = sperreAus(ergebnis.liste, heute).beine;
      if (beinSperre(b)) {
        teile.push(
          "Solange schon das Gehen schmerzt, gibt es auch auf dem Rad und im Ersatztraining keine harte Einheit: der Code ersetzt sie durch lockere. " +
            "Schreib bis dahin auch keinen Hüpftest und keine Sprünge in einen Plantext. " +
            "Frag in ein, zwei Tagen nach, ob Gehen und Treppen schmerzfrei sind (action update mit alltagSchmerzfrei).",
        );
      } else if (ergebnis.vorher && beinSperre(ergebnis.vorher)) {
        teile.push(
          beineNoch
            ? `Gehen ist für «${b.ort}» als schmerzfrei gemeldet. Wegen «${beineNoch.ort}» schmerzt das Gehen aber noch: harte Einheiten bleiben auch in den anderen Sportarten locker.`
            : "Gehen ist jetzt als schmerzfrei gemeldet: in den anderen Sportarten ist Intensität wieder planbar, der Plan wird angepasst. " +
                "Die pausierte Sportart bleibt in der Pause, bis auch der Belastungstest schmerzfrei ist.",
        );
      }
    } else if (b.stufe === "locker") {
      teile.push(
        `Sag ihm: die Sportart ist wieder erlaubt, aber nur Grundlage, kurz beginnen. ${beschwerdenHinweise(ergebnis.liste.filter((x) => x.id === b.id), heute).join(" ")} ` +
          `Abschliessen kannst du ab ${tagKurz(shiftIsoDate(b.stufeSeit, LOCKER_MINDESTENS_TAGE))}, wenn es schmerzfrei bleibt. Kommt der Schmerz zurück, sofort melden. ${kraftSatz(b)}`,
      );
    } else {
      teile.push(`${b.abklaerungOffenSeit ? "Die Sportart bleibt locker erlaubt." : "Nichts gesperrt."} Frag nach der nächsten Belastung nach dem Schmerz dabei (0–10), und erst am Morgen danach, ob es besser, gleich oder schlechter ist. Über ${SCHMERZ_GRENZE} oder schlechter → action update.`);
    }
    if (b.abklaerungOffenSeit) {
      teile.push(
        `«${b.ort}» kam innert acht Wochen zum zweiten Mal zurück${rueckfallText(abklaerungTage(b, ergebnis.liste))}. Empfiehl in DIESER Antwort klar, die Stelle von einer Fachperson ansehen zu lassen. ` +
          "Bis er das bestätigt (action update, abgeklaert mit grund), gibt es in dieser Sportart keine Intensität, auch wenn der Belastungstest schmerzfrei ist.",
      );
    }
    if (ergebnis.sperreGeaendert) {
      teile.push(
        ersetzt.length > 0
          ? `Im Plan sofort ersetzt (${ersetzt.length}): ${ersetzt.join("; ")}. Der Plan wird zusätzlich im Hintergrund angepasst — bis dahin gelten diese Ersatzeinheiten. Nenn ihm, was jetzt an den nächsten Tagen steht.`
          : "Im Plan war nichts zu ersetzen. Er wird im Hintergrund angepasst.",
      );
      // Der heutige Tag: was er schon gemacht hat, ist kein Auftrag mehr — und eine
      // Ersatzeinheit fuer heute ist keiner, wenn es heute beim Training passiert ist.
      if (heuteGemacht.length > 0) {
        teile.push(`Heute bleibt stehen, was er schon gemacht hat (${heuteGemacht.map((h) => `«${h.title}»`).join(", ")}): heute steht nichts mehr an, schlag für heute keine Ersatzeinheit vor.`);
      } else if (ersetzt.some((t) => t.startsWith(`${tagKurz(heute)} `))) {
        teile.push("Die erste Ersatzeinheit steht HEUTE im Plan. Ist es heute beim Training passiert oder hat er heute schon trainiert, steht heute nichts mehr an: sag ihm das, statt die Ersatzeinheit für heute anzubieten.");
      }
    }
  }
  if (fest.length > 0) {
    teile.push(
      `Feste Termine in der Sperre, die ich NICHT anfasse: ${fest.map((f) => `${f.date} «${f.title}» (${f.grund})`).join("; ")}. ` +
        "Klär mit ihm, ob er hingeht. Fällt einer aus: edit_planned_workouts mit fixFaelltAus: true.",
    );
  }
  if (!ergebnis.abgeschlossen && b.stufe !== "beobachten") {
    const rennen = await rennenInSicht(userId, heute);
    if (rennen.length > 0) teile.push(`Wettkämpfe in den nächsten vier Wochen: ${rennen.join("; ")}. Sprich an, was das dafür heisst — absagen (manage_races cancel) nur auf sein Wort.`);
  }
  const nachrichten = await offeneNachrichtenText(userId);
  if (nachrichten && ergebnis.sperreGeaendert) teile.push(nachrichten);
  return teile.join("\n");
}
