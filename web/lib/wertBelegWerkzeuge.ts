// Vor dem Schreiben: welche Werte eines Werkzeug-Aufrufs hat der Athlet genannt? (R-146)
//
// Der Coach ruft log_training, log_health_metric und manage_injury auf. Traegt der Aufruf eine Zahl,
// die der Athlet nicht gesagt hat, faellt genau DIESER Wert weg; der Rest laeuft weiter, und das
// Ergebnis sagt dem Coach, wonach er fragen soll. Die Regeln, was als genannt gilt, stehen in
// lib/wertBeleg.ts. Beide Dateien sind rein: tests/wertBeleg.test.mjs, tests/wertBelegWerkzeuge.test.mjs.
//
// NICHT geprueft werden Dauer und Distanz: die rechnet der Coach oft aus Uhrzeiten oder nimmt sie aus
// dem Plan (lib/trainingLogTool.ts). Und nichts bei Aufrufen ohne Nachricht des Athleten: ueber eine
// KI-App (lib/mcp/werkzeuge.ts) kennt der Code das Gespraech nicht, der Eintrag traegt dann die
// Herkunft «app».

import { alsListe, messzahl } from "./messreihen";
import { genannteWerte, istBelegt, lies, nannteWert, testBelegt, zahlOhneBezug, type Beleg, type BelegFeld } from "./wertBeleg";

type Eingabe = Record<string, unknown>;

export type BelegErgebnis = {
  input: Eingabe;
  /** Ein Satz je weggelassenem Wert, fuer das Modell. */
  abgelehnt: string[];
  /** Ist nach dem Weglassen nichts mehr einzutragen? Dann laeuft das Werkzeug gar nicht. */
  leer: boolean;
};

const NAME: Record<BelegFeld, string> = {
  rpe: "RPE",
  schmerz: "Schmerz bei Belastung",
  stress: "Stress",
  muedigkeit: "Müdigkeit",
  muskelkater: "Muskelkater",
  motivation: "Motivation",
  sprung: "Sprunghöhe",
  schlaf: "Schlafdauer",
  ruhepuls: "Ruhepuls",
  hrv: "HRV",
  gewicht: "Gewicht",
  puls: "Ø Puls",
  griff: "Griffkraft",
  mxRpe: "Teilwert",
};
const FRAGE: Partial<Record<BelegFeld, string>> = {
  rpe: "wie anstrengend war es von 1 (sehr locker) bis 10 (am Limit)?",
  schmerz: "wie stark ist der Schmerz bei Belastung von 0 (nichts) bis 10?",
  stress: "wie gestresst ist er von 1 (entspannt) bis 10 (extrem)?",
  muedigkeit: "Müdigkeit von 1 (ausgeruht) bis 5 (erschöpft)?",
  muskelkater: "Muskelkater von 1 (keiner) bis 5 (stark)?",
  motivation: "Motivation von 1 (keine Lust) bis 5 (brennt)?",
  mxRpe: "von 0 bis 10?",
};

function absage(feld: BelegFeld, wert: number, name = NAME[feld]): string {
  const frage = FRAGE[feld];
  return (
    `${name} ${wert} NICHT gespeichert: diese Zahl hat er nicht genannt. ` +
    `${frage ? `Frag ihn: ${frage} Trag erst seine Antwort ein` : "Frag ihn nach der Zahl und trag erst seine Antwort ein"}, und nenn die ${wert} nicht als seine Angabe.`
  );
}

/** Zwei Dinge zugleich gefragt, eine Zahl als Antwort: nicht raten, welches er meint (F-05). */
const absageOhneBezug = (feld: BelegFeld, wert: number): string =>
  `${NAME[feld]} ${wert} NICHT gespeichert: du hattest nach der Anstrengung UND nach der Beschwerde gefragt, und er hat nicht gesagt, was die ${wert} meint. ` +
  "Frag ihn mit einem Satz, welches von beiden, und trag erst danach etwas ein.";

/** Zahlen kommen bei manchen Anbietern als Text ("8", "3/10"). */
function zahlAus(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string" || !v.trim()) return null;
  const n = Number(v.replace(",", ".").replace(/\s*\/\s*10\s*$/, ""));
  return Number.isFinite(n) ? n : null;
}

/** Nimmt aus `quelle` jedes Feld heraus, dessen Zahl nicht belegt ist. */
function ohneUnbelegte(
  quelle: Eingabe,
  felder: readonly (readonly [string, BelegFeld, string?])[],
  belegt: (feld: BelegFeld, wert: number) => boolean,
  abgelehnt: string[],
  grund: (feld: BelegFeld, wert: number, name?: string) => string = absage,
): Eingabe {
  const rest = { ...quelle };
  for (const [schluessel, feld, name] of felder) {
    const wert = zahlAus(rest[schluessel]);
    if (wert == null || belegt(feld, wert)) continue;
    delete rest[schluessel];
    abgelehnt.push(grund(feld, wert, name));
  }
  return rest;
}

const MX_FELDER = [
  ["gripLinksPre", "griff", "Griffkraft links vorher"],
  ["gripLinksPost", "griff", "Griffkraft links danach"],
  ["gripLinksPlus10", "griff", "Griffkraft links nach 10 Min"],
  ["gripRechtsPre", "griff", "Griffkraft rechts vorher"],
  ["gripRechtsPost", "griff", "Griffkraft rechts danach"],
  ["gripRechtsPlus10", "griff", "Griffkraft rechts nach 10 Min"],
  ["armPumpRpe", "mxRpe", "Arm-Pump"],
  ["cardioRpe", "mxRpe", "Luft"],
  ["armRpe", "mxRpe", "Arme"],
  ["mentalRpe", "mxRpe", "Kopf"],
] as const;

const GESUNDHEIT_FELDER = [
  ["sleepHours", "schlaf"],
  ["restingHr", "ruhepuls"],
  ["hrv", "hrv"],
  ["weightKg", "gewicht"],
  ["stressScore", "stress"],
] as const;

const MORGEN_FELDER = [
  ["muedigkeit", "muedigkeit"],
  ["muskelkater", "muskelkater"],
  ["stress", "stress"],
  ["motivation", "motivation"],
  ["cmjCm", "sprung"],
] as const;

const istObjekt = (v: unknown): v is Eingabe => !!v && typeof v === "object" && !Array.isArray(v);
const hatWert = (e: Eingabe, ausser: readonly string[]): boolean =>
  Object.entries(e).some(([k, v]) => !ausser.includes(k) && v != null && v !== "" && !(istObjekt(v) && Object.keys(v).length === 0));

function training(roh: Eingabe, b: Beleg): BelegErgebnis {
  const abgelehnt: string[] = [];
  const belegt = (f: BelegFeld, w: number): boolean => istBelegt(f, w, b);
  if (roh.action === "delete" || roh.clearFeedback === true) return { input: roh, abgelehnt, leer: false };
  let input: Eingabe = { ...roh };
  const rpe = zahlAus(roh.rpe);
  if (rpe != null && rpe === b.eingetragenesRpe && !belegt("rpe", rpe)) {
    delete input.rpe;
    abgelehnt.push(`RPE ${rpe} steht bei dieser Einheit schon, es braucht keinen Eintrag und keine Rückfrage.`);
  }
  if (zahlOhneBezug(b)) input = ohneUnbelegte(input, [["rpe", "rpe"]], belegt, abgelehnt, absageOhneBezug);
  input = ohneUnbelegte(input, [["rpe", "rpe"], ["avgHr", "puls"]], belegt, abgelehnt);
  if (istObjekt(input.mx)) {
    const mx = ohneUnbelegte(input.mx, MX_FELDER, belegt, abgelehnt);
    input = { ...input, mx };
    if (!hatWert(mx, [])) delete input.mx;
  }
  // 'rate' und 'update' brauchen einen Wert, 'add' legt die Einheit auch ohne RPE an.
  const leer = abgelehnt.length > 0 && roh.action !== "add" && !hatWert(input, ["action", "date", "title", "type", "activityId", "clearFeedback"]);
  return { input, abgelehnt, leer };
}

function gesundheit(roh: Eingabe, b: Beleg): BelegErgebnis {
  const abgelehnt: string[] = [];
  if (roh.action === "delete") return { input: roh, abgelehnt, leer: false };
  let input = ohneUnbelegte(roh, GESUNDHEIT_FELDER, (f, w) => istBelegt(f, w, b), abgelehnt);
  if (istObjekt(input.morgenCheck)) {
    const morgenCheck = ohneUnbelegte(input.morgenCheck, MORGEN_FELDER, (f, w) => istBelegt(f, w, b), abgelehnt);
    input = { ...input, morgenCheck };
    if (!hatWert(morgenCheck, [])) delete input.morgenCheck;
  }
  let reihe: unknown = input.reihe;
  if (typeof reihe === "string") {
    try {
      reihe = JSON.parse(reihe);
    } catch {
      // Kein JSON: die Absage dazu formuliert das Werkzeug.
    }
  }
  if (Array.isArray(reihe) && !b.anhang) {
    // Eine Liste alter Messungen: er schickt sie oft als EINE Nachricht und bittet in der naechsten
    // darum, sie aufzunehmen. Deshalb zaehlt hier jede Zahl aus seinen Nachrichten.
    const texte = [b.aktuell, ...b.verlauf.filter((m) => m.role === "user").map((m) => m.content)].map(lies);
    const fehlt: string[] = [];
    const sauber = reihe.map((e) => {
      if (!istObjekt(e)) return e;
      const ohne: string[] = [];
      const rest = ohneUnbelegte(e, GESUNDHEIT_FELDER.slice(0, 4), (f, w) => nannteWert(f, w, texte), ohne);
      if (ohne.length > 0) fehlt.push(`${String(e.date ?? "ohne Datum")}: ${Object.keys(e).filter((k) => !(k in rest)).map((k) => `${k} ${String(e[k])}`).join(", ")}`);
      return rest;
    });
    if (fehlt.length > 0) {
      input = { ...input, reihe: sauber.filter((e) => !istObjekt(e) || hatWert(e, ["date"])) };
      if ((input.reihe as unknown[]).length === 0) delete input.reihe;
      abgelehnt.push(`Aus der Messreihe NICHT gespeichert, weil er diese Zahlen nicht genannt hat: ${fehlt.slice(0, 12).join("; ")}${fehlt.length > 12 ? ` und ${fehlt.length - 12} weitere` : ""}. Frag bei diesen nach.`);
    }
  }
  const werte = input.werte == null ? null : alsListe(input.werte);
  if (werte) {
    const genannt = genannteWerte(b);
    // Was keine Zahl ist, laeuft weiter: die Absage dazu formuliert das Werkzeug.
    const stimmt = (e: Eingabe): boolean => genannt(messzahl(e.wert) ?? NaN) || messzahl(e.wert) == null;
    const fehlt = werte.filter((e) => !stimmt(e)).map((e) => `${String(e.groesse ?? "ohne Namen")} ${String(e.wert)}`);
    if (fehlt.length > 0) {
      input = { ...input, werte: werte.filter(stimmt) };
      if ((input.werte as unknown[]).length === 0) delete input.werte;
      abgelehnt.push(`NICHT gespeichert, weil er diese Zahlen nicht genannt hat: ${fehlt.slice(0, 12).join(", ")}${fehlt.length > 12 ? ` und ${fehlt.length - 12} weitere` : ""}. Frag ihn danach, und nenn sie nicht als seine Angabe.`);
    }
  }
  return { input, abgelehnt, leer: abgelehnt.length > 0 && !hatWert(input, ["action", "date"]) };
}

function beschwerde(roh: Eingabe, b: Beleg): BelegErgebnis {
  const abgelehnt: string[] = [];
  // `urheber` setzt nur der Code, nie das Modell.
  const { urheber: _vomModell, ...ohneUrheber } = roh;
  void _vomModell;
  const input = ohneUnbelegte(ohneUrheber, [["schmerzBelastung", "schmerz"]], (f, w) => istBelegt(f, w, b), abgelehnt, zahlOhneBezug(b) ? absageOhneBezug : absage);
  if (input.schmerzBelastung != null) input.urheber = "athlet";
  if ((input.belastungstestSchmerzfrei === true || input.belastungstestSchmerzfrei === "true") && !testBelegt(b)) {
    delete input.belastungstestSchmerzfrei;
    abgelehnt.push(
      "Belastungstest NICHT übernommen: einen Test hat er nicht erwähnt. Bitte ihn, zehnmal einbeinig zu hüpfen (oder zehn Zehenstände oder Kniebeugen), und trag das Ergebnis erst danach ein.",
    );
  }
  // Nie leer: ohne Zahl sagt das Werkzeug selbst, welche Angaben zur Beschwerde noch fehlen.
  return { input, abgelehnt, leer: false };
}

const PRUEFER: Record<string, (input: Eingabe, b: Beleg) => BelegErgebnis> = {
  log_training: training,
  log_health_metric: gesundheit,
  manage_injury: beschwerde,
};

export function nurBelegteWerte(werkzeug: string, input: unknown, b: Beleg): BelegErgebnis {
  const pruefer = PRUEFER[werkzeug];
  if (!pruefer || !istObjekt(input)) return { input: (input ?? {}) as Eingabe, abgelehnt: [], leer: false };
  return pruefer(input, b);
}
