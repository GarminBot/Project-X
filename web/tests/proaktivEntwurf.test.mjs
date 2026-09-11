// Der Vorfall vom 10.09.2026: statt der Morgennachricht kam nur die
// Werkzeug-Bestaetigung.
//
// Was in Produktion passierte (belegt ueber api_usage und coach_messages):
// der Morgengruss schrieb in Runde 1 die vollstaendige Nachricht (632
// Output-Tokens) UND rief schedule_message. Das Werkzeug meldete "fuer diesen
// Tag steht schon eine Nachricht". Der Abschluss-Aufruf schrieb 122 Tokens:
// "Die Erinnerung nach dem Fussballtraining steht schon — ich melde mich heute
// Abend um 21:30." Das war die GANZE Morgennachricht, die beim Athleten ankam.
//
// Zwei Ursachen, beide hier geprueft:
//  (1) der Entwurf aus Runde 1 ging als assistant-Nachricht in den Verlauf
//      zurueck — aus Modellsicht war der Morgengruss damit GESAGT, und der
//      Abschluss folgerichtig nur noch der Nachtrag. Gegen diese Struktur kommt
//      kein Prompt an: CLOSING_REQUEST_PROAKTIV sagt seit dem 03.09. woertlich
//      "ein Werkzeug-Aufruf ersetzt den Anlass NICHT".
//  (2) die schon eingeplanten Nachrichten standen NIRGENDS im Kontext — nur
//      das Werkzeug kannte sie. Der Coach MUSSTE es rufen, um nachzusehen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { proaktiveWerkzeugRunde } from "../lib/proaktivRunde.ts";
import { geplanteNachrichtenBlock } from "../lib/coach.ts";

const antwort = (content, stop = "end_turn") => ({
  content,
  stop_reason: stop,
  usage: { input_tokens: 100, output_tokens: 50 },
  model: "test-modell",
});

const MORGENGRUSS =
  "Guten Morgen Fynn. Deine Nacht: 6.6 h Schlaf, Ruhepuls 50 bpm. " +
  "Heute Abend um 19:30 steht das Fussballtraining an.";

/** Der gemeldete Fall, nachgestellt: Text + Werkzeug in Runde 1. */
async function laufMitWerkzeug(abschlussText) {
  const aufrufe = [];
  const r = await proaktiveWerkzeugRunde({
    userId: "u1",
    label: "briefing",
    model: "m",
    maxTokens: 2000,
    system: "sys",
    messages: [{ role: "user", content: "Schreib den Morgengruss." }],
    aufruf: async (a) => {
      aufrufe.push(a);
      if (aufrufe.length === 1) {
        return antwort([
          { type: "text", text: MORGENGRUSS },
          { type: "tool_use", id: "t1", name: "schedule_message", input: { operation: "plan" } },
        ]);
      }
      return antwort(abschlussText ? [{ type: "text", text: abschlussText }] : []);
    },
    dispatch: async () => "Fuer diesen Tag steht schon eine Nachricht um 21:30.",
  });
  return { r, aufrufe };
}

test("der Entwurf geht NICHT als gesagter Text in den Abschluss-Aufruf zurueck", async () => {
  const { aufrufe } = await laufMitWerkzeug("Kurze Bestaetigung.");
  assert.equal(aufrufe.length, 2);
  const echo = aufrufe[1].messages.find((m) => m.role === "assistant");
  assert.ok(echo, "die assistant-Nachricht mit dem tool_use fehlt");
  assert.ok(Array.isArray(echo.content));
  // Der tool_use MUSS bleiben — ohne ihn haengt das tool_result in der Luft.
  assert.ok(echo.content.some((b) => b.type === "tool_use" && b.name === "schedule_message"));
  // Der Entwurf darf NICHT dabei sein: genau er liess das Modell glauben, die
  // Nachricht sei schon raus.
  assert.ok(
    !echo.content.some((b) => b.type === "text"),
    "der Entwurf ging als gesagter Text zurueck — das ist die Ursache des 10.09.-Vorfalls",
  );
  assert.ok(!JSON.stringify(aufrufe[1].messages).includes("Guten Morgen Fynn"));
});

test("der Abschluss-Text ist die Nachricht — nie an den Entwurf geklebt", async () => {
  const { r } = await laufMitWerkzeug("Guten Morgen Fynn. 6.6 h Schlaf, heute Abend Fussball. Ich frage danach nach.");
  assert.ok(r.text.startsWith("Guten Morgen"));
  // Kein Aneinanderhaengen: das waere die Zusammenkleb-Klasse aus dem Chat
  // ("...oder laeufts so?Erledigt.").
  assert.equal(r.text.split("Guten Morgen").length - 1, 1, "Entwurf und Abschluss wurden zusammengeklebt");
});

test("leerer Abschluss: KEIN Rueckfall auf den Entwurf — er kann eine unwahre Zusage tragen", async () => {
  // Der Entwurf entstand VOR dem tool_result. Hier hat das Werkzeug abgelehnt
  // ("steht schon"), der Entwurf koennte aber "ich hab dir eine Erinnerung
  // eingeplant" sagen. Ihn auszuliefern hiesse, eine Zusage zu verschicken,
  // die niemand eingeloest hat — teurer als eine ausgefallene Nachricht.
  // lib/briefing.ts wiederholt bei leerem Text von selbst.
  const { r } = await laufMitWerkzeug("");
  assert.equal(r.text, "", "der ungeprueft Entwurf ging als fertige Nachricht raus");
});

test("ohne Werkzeug bleibt alles wie bisher: ein Aufruf, sein Text", async () => {
  const aufrufe = [];
  const r = await proaktiveWerkzeugRunde({
    userId: "u1",
    label: "briefing",
    model: "m",
    maxTokens: 2000,
    system: "sys",
    messages: [{ role: "user", content: "hallo" }],
    aufruf: async (a) => {
      aufrufe.push(a);
      return antwort([{ type: "text", text: MORGENGRUSS }]);
    },
    dispatch: async () => "nie gerufen",
  });
  assert.equal(aufrufe.length, 1);
  assert.equal(r.text, MORGENGRUSS);
});

// ── (2) Die Ursache: die Liste stand nirgends im Kontext ────────────────────

const zone = "Europe/Zurich";

// Die Zeitpunkte sind RELATIV zum echten Heute.
//
// geplanteNachrichtenBlock filtert gegen todayIsoIn() — eine auf ein Datum
// genagelte Fixture faellt am naechsten Tag um, und genau das ist am
// 11.09.2026 passiert: aus dem 10.09. wurde gestern, die Eintraege fielen
// aus dem Fenster, und zwei Tests meldeten einen Fehler, den es nicht gab.
const tagIn = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(d);
const TAG = 24 * 60 * 60 * 1000;
const HEUTE_ISO = tagIn(new Date());
const MORGEN_ISO = tagIn(new Date(Date.now() + TAG));
const SPAETER_ISO = tagIn(new Date(Date.now() + 21 * TAG));
/** Ein Zeitpunkt am genannten Tag. */
const um = (iso, uhrzeitUtc) => new Date(`${iso}T${uhrzeitUtc}:00Z`);
/** Die Ortszeit, die im Block stehen MUSS — mit Intl, damit es auch im Winter stimmt. */
const ortszeit = (d) =>
  new Intl.DateTimeFormat("de-CH", { timeZone: zone, hour: "2-digit", minute: "2-digit" }).format(d);

test("geplante Nachrichten von heute stehen im Kontext — mit Uhrzeit und Anlass", () => {
  const t = geplanteNachrichtenBlock(
    [{ sendAt: um(HEUTE_ISO, "19:30"), anlass: "Trainingsempfinden Fussball", text: "Wie war das Training?" }],
    zone,
  );
  assert.ok(t.includes(ortszeit(um(HEUTE_ISO, "19:30"))), "die Ortszeit fehlt");
  assert.match(t, /Trainingsempfinden Fussball/);
  assert.match(t, /Wie war das Training\?/);
  // Der Satz, der den Nachsehen-Aufruf ueberfluessig macht.
  assert.match(t, /musst dafuer nichts tun/i);
});

test("der Leerfall ist eine Aussage, keine Leerstelle", () => {
  const t = geplanteNachrichtenBlock([], zone);
  assert.match(t, /keine eingeplant/i);
});

test("nur heute und morgen — was weiter weg liegt, blaeht den Kontext nur auf", () => {
  const t = geplanteNachrichtenBlock(
    [
      { sendAt: um(HEUTE_ISO, "19:30"), anlass: "Anlass-heute", text: "A" },
      { sendAt: um(MORGEN_ISO, "06:00"), anlass: "Anlass-morgen", text: "B" },
      { sendAt: um(SPAETER_ISO, "06:00"), anlass: "in drei Wochen", text: "C" },
    ],
    zone,
  );
  // Eigene Anlass-Namen: "heute" und "morgen" stehen auch in der Ueberschrift
  // des Blocks — eine Pruefung darauf waere gruen, ohne einen Eintrag zu sehen.
  assert.match(t, /Anlass-heute/);
  assert.match(t, /Anlass-morgen/);
  assert.ok(!t.includes("in drei Wochen"), "eine weit entfernte Nachricht steht im Kontext");
});

test("OHNE geladene Liste gar kein Block — 'keine eingeplant' waere eine Behauptung", () => {
  // Der Unterschied entscheidet ueber wahr und falsch. Vier Kontext-Aufrufer
  // (Essensfoto, Plan-Erstellung, plan-roll, Naehrwertziele) geben die Liste
  // bewusst nicht mit; sie bekaemen sonst einen Satz untergeschoben, den sie
  // nicht wissen koennen. Eine LEERE Liste heisst dagegen "nachgesehen".
  assert.equal(geplanteNachrichtenBlock(undefined, zone), "");
  assert.match(geplanteNachrichtenBlock([], zone), /keine eingeplant/i);
});

// ── Verdrahtung: der Block landet wirklich im Kontext ───────────────────────
//
// Die Tests oben pruefen die reine Funktion. Das allein reicht nicht: eine
// Render-Funktion ohne Aufrufer ist von einer fehlenden nicht zu
// unterscheiden — genau die Klasse, an der in diesem Projekt schon
// mehrfach eine Zusage still ins Leere lief (koerperZeile las ein Feld, das
// getAthleteProfile gar nicht liefert). Deshalb hier der ECHTE
// buildAthleteContext.

const { buildAthleteContext } = await import("../lib/coach.ts");

const PROFIL = {
  userId: "u1",
  sport: "laufsport",
  level: "amateur",
  goal: null,
  city: null,
  timezone: "Europe/Zurich",
  coachStyle: "partner",
  replyLength: "mittel",
  trainingApproach: "balanced",
};

const GEPLANT = [
  { sendAt: um(HEUTE_ISO, "19:30"), anlass: "Trainingsempfinden Fussball", text: "Wie war das Training?" },
];

const baue = (opts) =>
  buildAthleteContext({
    profile: PROFIL,
    memory: [],
    activities: [],
    healthDays: [],
    races: [],
    plan: [],
    compact: true,
    tiefe: "knapp",
    ...opts,
  });

test("proaktiver Pfad: der Block steht INLINE im Kontext", () => {
  // Die proaktiven Pfade haben keinen fluechtigen Teil — bei ihnen muss er
  // im Text selbst stehen, sonst sieht ihn ausgerechnet der Kanal nicht, der
  // schedule_message rufen kann.
  const t = baue({ geplant: GEPLANT });
  assert.match(t, /GEPLANTE NACHRICHTEN/);
  assert.match(t, /Trainingsempfinden Fussball/);
});

test("Chat: der Block steht im FLUECHTIGEN Teil, nicht im gecachten Prefix", () => {
  // Er aendert sich, sobald eine Nachricht rausgeht — im gecachten Prefix
  // wuerde er ihn bei jeder Zustellung entwerten.
  const out = { text: "" };
  const prefix = baue({ geplant: GEPLANT, ohneJetzt: true, frage: "hi", fluechtigOut: out });
  assert.match(out.text, /GEPLANTE NACHRICHTEN/, "der Block fehlt im fluechtigen Teil");
  assert.ok(!prefix.includes("GEPLANTE NACHRICHTEN"), "der Block steht im gecachten Prefix und entwertet ihn");
});

test("REGRESSION: ein Aufrufer ohne die Liste bekommt den Kontext wie vorher", () => {
  // Kein Block, keine Behauptung — und sonst kein Zeichen Unterschied zu dem
  // Kontext, den diese Aufrufer vor dem 10.09. bekommen haben.
  const ohne = baue({});
  assert.ok(!ohne.includes("GEPLANTE NACHRICHTEN"), "eine Behauptung fuer einen Aufrufer, der nichts geladen hat");
  // Die leere Liste ist der einzige Unterschied: sie fuegt genau den Leersatz
  // hinzu und veraendert sonst nichts.
  const mit = baue({ geplant: [] });
  const ohneLeersatz = mit
    .split("\n")
    .filter((z) => !z.startsWith("GEPLANTE NACHRICHTEN"))
    .join("\n");
  assert.equal(ohneLeersatz.replace(/\n{3,}/g, "\n\n").trim(), ohne.replace(/\n{3,}/g, "\n\n").trim());
});

test("thinking-Bloecke ueberleben die Runde — sonst bricht der Not-Schalter auf Claude", async () => {
  // Anthropic verlangt in einer Werkzeug-Runde die thinking-Bloecke
  // UNVERAENDERT zurueck; fehlen sie, ist es ein 400er. denkenFuer() liefert
  // Sonnet {type: "adaptive"}, also erweitertes Denken. Heute laufen die
  // Kanaele auf GLM und es faellt nicht auf — der dokumentierte Not-Schalter
  // auf Claude (Modellwahl auf /admin) waere aber in einem Hintergrund-Job
  // gebrochen, wo es niemand sieht.
  //
  // Weg faellt deshalb NUR der Text, nicht "alles ausser tool_use".
  const aufrufe = [];
  await proaktiveWerkzeugRunde({
    userId: "u1",
    label: "briefing",
    model: "m",
    maxTokens: 2000,
    system: "sys",
    messages: [{ role: "user", content: "Schreib den Morgengruss." }],
    aufruf: async (a) => {
      aufrufe.push(a);
      if (aufrufe.length === 1) {
        return antwort([
          { type: "thinking", thinking: "Ueberlege...", signature: "sig-abc" },
          { type: "text", text: MORGENGRUSS },
          { type: "tool_use", id: "t1", name: "schedule_message", input: {} },
        ]);
      }
      return antwort([{ type: "text", text: "Fertige Nachricht." }]);
    },
    dispatch: async () => "ok",
  });
  const echo = aufrufe[1].messages.find((m) => m.role === "assistant");
  const typen = echo.content.map((b) => b.type);
  assert.ok(typen.includes("thinking"), "der thinking-Block fehlt — Anthropic lehnt das mit 400 ab");
  assert.ok(typen.includes("tool_use"));
  assert.ok(!typen.includes("text"), "der Entwurf ging doch als gesagter Text zurueck");
  assert.equal(echo.content.find((b) => b.type === "thinking").signature, "sig-abc", "Signatur muss unveraendert bleiben");
});

