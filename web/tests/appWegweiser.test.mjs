// Wächter: der Coach sagt, wo was in der App steht — und es stimmt.
//
// ── WOFÜR ───────────────────────────────────────────────────────────────────
// 13.11.2026, Fynn: „hab heute gefragt, wo ich mit ihm whatsapp verbinden kann
// dann hat er immernoch gesagt auf /verbindungen das ist ja falsch.“ Die
// Antwort im Chat: „Über /verbindungen — dort kannst du WhatsApp neben Telegram
// als Kanal verbinden“. Telegram und WhatsApp stehen seit dem 15.09.2026 im
// Coach-Chat. Der Coach hatte keine Karte der App und schloss von „verweis auf
// /verbindungen“ (Geräte) auf alles, was nach „verbinden“ klingt.
//
// Seither antwortet er aus lib/appWegweiser.ts. Dieser Test hält die Liste an
// der App fest:
//   - jeder Punkt aus lib/appMenue.ts hat einen Eintrag, in derselben Folge;
//   - Leiste und Liste hinter «Mehr» zeichnen diese Liste, keine zweite,
//     und der Coach nennt den Weg so, wie er ihn sieht (seit dem 02.12.2026
//     gibt es kein Menü mehr: «Coach» bzw. «Mehr» → «Verbindungen»);
//   - jede Beschriftung steht auf IHRER Seite — in einer Datei, die die Seite
//     tatsächlich lädt, und nicht bloss in einem Kommentar;
//   - wo der Wegweiser sagt „Telegram und WhatsApp stehen NICHT hier“, gibt es
//     dort auch keinen Knopf, der einen Messenger verknüpft;
//   - jedes Werkzeug, das er als „kann ich selbst“ nennt, gibt es;
//   - der Text steht im System-Block, den jeder Kanal nimmt, und die
//     Messenger-Zeile im Kontext folgt derselben Regel wie der Knopf.
//
// Zieht ein Abschnitt um oder heisst er anders, wird dieser Test rot — bevor
// der Coach den Athleten an eine Stelle schickt, die es nicht mehr gibt.

import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { APP_MENUE } from "../lib/appMenue.ts";
import { MEHR_ZUSATZ, WEGWEISER, menuepunkt, messengerZeile, wegZu, wegweiserText } from "../lib/appWegweiser.ts";
import { COACH_TOOLS } from "../lib/coachTools.ts";
import { buildAthleteContext, coachSystemBlocks } from "../lib/coach.ts";

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const abs = (rel) => path.join(WEB, rel);
const lies = (rel) => fs.readFileSync(abs(rel), "utf8");

/**
 * Kommentare weg — eine Beschriftung, die nur noch in einem Kommentar steht
 * („Lag vorher auf /verbindungen (Telegram)“), steht nicht auf dem Bildschirm.
 * `//` nur, wenn kein Doppelpunkt davorsteht: sonst ginge jede Adresse
 * („https://t.me/…“) mit.
 */
function ohneKommentare(code) {
  return code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/[^\n]*/g, "$1");
}

// ── WELCHE DATEIEN EINE SEITE LÄDT ─────────────────────────────────────────
const IMPORT_RE = /(?:import|export)\s[^"'`;]*?from\s*["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g;

function aufloesen(von, spec) {
  let basis;
  if (spec.startsWith("@/")) basis = path.join(WEB, spec.slice(2));
  else if (spec.startsWith(".")) basis = path.resolve(path.dirname(von), spec);
  else return null; // ein Paket
  for (const endung of ["", ".tsx", ".ts", "/index.tsx", "/index.ts"]) {
    const p = basis + endung;
    if (fs.existsSync(p) && fs.statSync(p).isFile()) return p;
  }
  return null;
}

// Je Datei einmal gelesen und aufgelöst: die Seiten teilen sich den grössten
// Teil von lib/, und jeder Lauf über OneDrive kostet.
const importeCache = new Map();
function importeVon(datei) {
  if (!importeCache.has(datei)) {
    const ziele = [];
    for (const m of fs.readFileSync(datei, "utf8").matchAll(IMPORT_RE)) {
      const ziel = aufloesen(datei, m[1] ?? m[2]);
      if (ziel) ziele.push(ziel);
    }
    importeCache.set(datei, ziele);
  }
  return importeCache.get(datei);
}

const erreichbarCache = new Map();
/** Alle Dateien, die von `startRel` aus über Importe geladen werden (absolute Pfade). */
function erreichbar(startRel) {
  if (erreichbarCache.has(startRel)) return erreichbarCache.get(startRel);
  const start = abs(startRel);
  const gesehen = new Set([start]);
  const offen = [start];
  while (offen.length) {
    for (const ziel of importeVon(offen.pop())) {
      if (!gesehen.has(ziel)) {
        gesehen.add(ziel);
        offen.push(ziel);
      }
    }
  }
  erreichbarCache.set(startRel, gesehen);
  return gesehen;
}

const seiteDatei = (pfad) => (pfad === "/" ? "app/page.tsx" : `app${pfad}/page.tsx`);

/**
 * Wo die Beschriftungen jeder Seite stehen. Jede Datei muss von der Seite aus
 * geladen werden (Test unten) — sonst stünde eine Beschriftung hier, die auf
 * dieser Seite gar nicht erscheint.
 */
const QUELLEN = {
  "/": ["app/page.tsx", "components/ActivitiesPanel.tsx", "components/StravaBeschreibungBlock.tsx"],
  "/coach": ["app/coach/page.tsx", "components/coach/CoachEinstellungen.tsx", "components/profil/Schalter.tsx"],
  "/plan": ["app/plan/page.tsx", "components/plan/Wochenband.tsx", "components/CourseUpload.tsx"],
  "/freunde": ["app/freunde/page.tsx"],
  "/analytics": ["app/analytics/page.tsx", "lib/analyseKapitel.ts"],
  "/ernaehrung": ["app/ernaehrung/page.tsx"],
  "/verbindungen": ["app/verbindungen/page.tsx", "components/SourcePriorityPanel.tsx", "components/CalendarAccessPanel.tsx"],
  "/profil": ["app/profil/page.tsx", "components/KontoPanel.tsx", "components/MfaPanel.tsx"],
  "/abo": ["app/abo/page.tsx", "components/AboPauseAbschnitt.tsx"],
  "/ki": ["app/ki/page.tsx", "components/KopierAdresse.tsx"],
  "/tools": ["app/tools/page.tsx"],
};

/** Alles in «» — so nennt der Coach eine Beschriftung, also muss sie stimmen. */
const zitate = (text) => [...(text ?? "").matchAll(/«([^»]+)»/g)].map((m) => m[1]);

/** Die Beschriftungen einer Seite: Abschnitte, Knöpfe und was in «» in den Sätzen steht. */
function beschriftungen(seite) {
  const menue = new Set(APP_MENUE.map((m) => m.label));
  const aus = [seite.kurz, seite.lage, seite.nicht, ...seite.orte.map((o) => o.was)].flatMap(zitate).filter((z) => !menue.has(z));
  return [...seite.orte.flatMap((o) => [o.beschriftung, ...(o.knoepfe ?? [])]), ...aus];
}

test("jeder Punkt hat einen Eintrag im Wegweiser und umgekehrt, in derselben Folge", () => {
  assert.deepEqual(
    WEGWEISER.map((s) => s.pfad),
    APP_MENUE.map((m) => m.href),
    "Wegweiser (lib/appWegweiser.ts) und Liste (lib/appMenue.ts) laufen auseinander — eine Seite, die in der App steht, kennt der Coach sonst nicht",
  );
  for (const m of APP_MENUE) {
    assert.ok(fs.existsSync(abs(seiteDatei(m.href))), `Punkt «${m.label}»: ${seiteDatei(m.href)} gibt es nicht`);
    assert.equal(menuepunkt(m.href), m.label);
  }
  assert.throws(() => menuepunkt("/gibtsnicht"), /steht nicht in lib\/appMenue\.ts/);
});

/** Was in der Liste hinter «Mehr» selbst steht (MEHR_ZUSATZ) — von der Leiste aus geladen. */
const MEHR_QUELLEN = ["components/MehrMenue.tsx", "components/AbmeldenKnopf.tsx"];

test("Leiste und Liste hinter «Mehr» zeichnen dieselbe Liste, keine zweite", () => {
  // Die Leiste (Handy unten, ab lg in der Kopfzeile) und die Liste, die
  // «Mehr» öffnet — die zwei Stellen, an denen die Punkte heute stehen.
  for (const datei of ["components/Nav.tsx", "components/MehrMenue.tsx"]) {
    assert.ok(erreichbar(datei).has(abs("lib/appMenue.ts")), `${datei} lädt lib/appMenue.ts nicht`);
    const code = ohneKommentare(lies(datei));
    for (const m of APP_MENUE) {
      assert.equal(code.includes(`label: "${m.label}"`), false, `${datei} führt «${m.label}» ein zweites Mal selbst — die Liste gehört nach lib/appMenue.ts`);
    }
  }
  assert.ok(erreichbar("components/Nav.tsx").has(abs("components/MehrMenue.tsx")), "die Leiste öffnet die Liste hinter «Mehr» nicht — die Hälfte der Seiten wäre unerreichbar");
});

test("der Weg, den der Coach nennt: «Coach» in der Leiste, «Mehr» → «Verbindungen» in der Liste — nie ein Menü oben rechts", () => {
  for (const m of APP_MENUE) {
    assert.equal(wegZu(m.href), m.ort === "leiste" ? `«${m.label}»` : `«Mehr» → «${m.label}»`);
  }
  const text = wegweiserText();
  for (const m of APP_MENUE) assert.ok(text.includes(`- ${wegZu(m.href)}: `), `die Zeile zu «${m.label}» nennt den Weg nicht`);
  // Bis zum 02.12.2026 stand hier „Menü (oben rechts) → Menüpunkt“. Den Knopf
  // gibt es nicht mehr: wer ihn nennt, schickt den Athleten ins Leere.
  assert.doesNotMatch(text, /oben rechts\)|Im Menü|Menüpunkt/, "der Wegweiser nennt noch das Menü");
  assert.match(text, /Ein Menü oben rechts gibt es nicht mehr/);
  // Was im alten Menü selbst stand, kennt der Coach weiter: die Darstellung
  // beim Profil, Abmelden ganz unten in der Liste hinter «Mehr».
  const profil = WEGWEISER.find((s) => s.pfad === "/profil");
  assert.ok(profil.orte.some((o) => o.beschriftung === "Darstellung"), "«Darstellung» fehlt beim Profil im Wegweiser");
  assert.deepEqual(MEHR_ZUSATZ.map((o) => o.beschriftung), ["Abmelden"]);
  assert.ok(text.includes("- «Mehr» → «Abmelden»."), "der Wegweiser sagt nicht, wo man sich abmeldet");
  assert.doesNotMatch(ohneKommentare(lies("components/Nav.tsx")), /aria-haspopup="menu"|>\s*Menü\s*</, "in der Kopfzeile steht wieder ein Menü-Knopf");
});

test("jede Beschriftung steht auf ihrer Seite — in einer Datei, die die Seite lädt", () => {
  let geprueft = 0;
  for (const s of WEGWEISER) {
    const quellen = QUELLEN[s.pfad];
    assert.ok(quellen, `${s.pfad}: keine Quelldateien im Test hinterlegt`);
    const geladen = erreichbar(seiteDatei(s.pfad));
    for (const q of quellen) {
      assert.ok(geladen.has(abs(q)), `${s.pfad}: ${q} wird von ${seiteDatei(s.pfad)} nicht geladen — die Beschriftung stünde dann woanders`);
    }
    const texte = quellen.map((q) => ohneKommentare(lies(q)));
    for (const b of beschriftungen(s)) {
      assert.ok(
        texte.some((t) => t.includes(b)),
        `«${b}» steht auf keiner Datei der Seite «${menuepunkt(s.pfad)}» (${quellen.join(", ")}). Umbenannt oder umgezogen? Dann lib/appWegweiser.ts nachführen.`,
      );
      geprueft++;
    }
  }
  const mehr = MEHR_QUELLEN.map((q) => ohneKommentare(lies(q)));
  for (const q of MEHR_QUELLEN) assert.ok(erreichbar("components/Nav.tsx").has(abs(q)), `${q} hängt nicht an der Leiste`);
  for (const o of MEHR_ZUSATZ) {
    assert.ok(mehr.some((t) => t.includes(o.beschriftung)), `«${o.beschriftung}» steht nicht in der Liste hinter «Mehr» (${MEHR_QUELLEN.join(", ")})`);
    geprueft++;
  }
  // Eine leere Schleife wäre grün: mindestens so viele, wie es heute sind.
  assert.ok(geprueft >= 60, `nur ${geprueft} Beschriftungen geprüft — ist die Liste leer gelaufen?`);
});

test("Telegram und WhatsApp: der Wegweiser nennt den Coach-Chat, und unter «Verbindungen» gibt es keinen Messenger-Knopf", () => {
  // Wo der Knopf laut Wegweiser steht.
  const mitKnopf = WEGWEISER.filter((s) => beschriftungen(s).includes("WhatsApp verknüpfen")).map((s) => s.pfad);
  assert.deepEqual(mitKnopf, ["/coach"], "«WhatsApp verknüpfen» gehört genau zur Seite «Coach»");
  assert.ok(beschriftungen(WEGWEISER.find((s) => s.pfad === "/coach")).includes("Telegram verknüpfen"));

  // Wo die App wirklich Messenger verknüpft: jede Oberfläche, die
  // generateLinkCode aufruft (Coach-Chat, Karte im Chat, Einrichtung).
  const ui = [];
  const sammle = (rel) => {
    for (const e of fs.readdirSync(abs(rel), { withFileTypes: true })) {
      const r = `${rel}/${e.name}`;
      if (e.isDirectory()) sammle(r);
      else if (/\.tsx?$/.test(e.name)) ui.push(r);
    }
  };
  sammle("app");
  sammle("components");
  const verknuepfer = ui.filter((f) => ohneKommentare(lies(f)).includes("generateLinkCode"));
  assert.ok(verknuepfer.length >= 2, `nur ${verknuepfer.length} Oberflächen verknüpfen Messenger — sucht der Test noch richtig?`);

  const coach = erreichbar("app/coach/page.tsx");
  assert.ok(verknuepfer.some((f) => coach.has(abs(f))), "von «Coach» aus lässt sich kein Messenger verknüpfen — dann stimmt der Wegweiser nicht mehr");

  // Die Aussage „NICHT hier“ muss stimmen: keine dieser Oberflächen hängt an /verbindungen.
  const verbindungen = erreichbar("app/verbindungen/page.tsx");
  for (const f of verknuepfer) {
    assert.equal(verbindungen.has(abs(f)), false, `${f} verknüpft Messenger und wird von /verbindungen geladen — der Wegweiser sagt dort „NICHT hier“`);
  }
  const v = WEGWEISER.find((s) => s.pfad === "/verbindungen");
  assert.match(v.nicht ?? "", /Telegram und WhatsApp/, "der Wegweiser sagt bei «Verbindungen» nicht mehr, dass die Messenger dort fehlen");
  assert.ok(zitate(v.nicht).includes(menuepunkt("/coach")), "der Wegweiser sagt bei «Verbindungen» nicht, wo die Messenger stattdessen stehen");
});

test("was der Coach selbst umstellen kann, kann er wirklich", () => {
  const vorhanden = new Set(COACH_TOOLS.map((t) => t.name));
  const genannt = WEGWEISER.flatMap((s) => s.orte.map((o) => o.werkzeug)).filter(Boolean);
  assert.ok(genannt.length >= 10, `nur ${genannt.length} Werkzeuge genannt — ist die Liste leer gelaufen?`);
  for (const w of genannt) assert.ok(vorhanden.has(w), `der Wegweiser nennt [${w}], das Werkzeug gibt es nicht`);
  // Ein Messenger lässt sich nur mit dem Code des Athleten verknüpfen — kein
  // Werkzeug darf das versprechen.
  const messenger = WEGWEISER.find((s) => s.pfad === "/coach").orte.find((o) => o.beschriftung === "Telegram und WhatsApp");
  assert.equal(messenger.werkzeug, undefined, "verknüpfen kann nur er, nicht der Coach");
  // Ohne Werkzeug bot das Modell trotzdem an, Telegram „gleich freizuschalten“ (Probe 13.11.2026).
  assert.match(wegweiserText(), /Ohne \[Werkzeug\] kann nur er es tun/);
});

test("der Wegweiser steht im System-Block, den jeder Kanal nimmt — und bleibt kurz", () => {
  const text = wegweiserText();
  for (const suffix of ["", "\n- Du schreibst per Messenger: kurze Nachrichten."]) {
    const [basis] = coachSystemBlocks(suffix);
    assert.ok(basis.text.includes(text), "der Wegweiser fehlt im gemeinsamen System-Block (lib/coach.ts, coachSystemBlocks)");
  }
  for (const m of APP_MENUE) assert.ok(text.includes(`«${m.label}»`), `«${m.label}» fehlt im Text`);
  // „Pfade sind nur für dich“ reichte nicht: eine von sieben Antworten schrieb „Auf /coach steht …“ (Probe 13.11.2026).
  assert.match(text, /Schreib ihm nie einen Pfad wie \/coach oder \/verbindungen/);
  // Wie der Messenger-Abschnitt bei EINEM Athleten heisst, gehört in seine
  // Zeile, nicht in die Liste für alle: mit „ohne WhatsApp heisst er nur
  // «Telegram»“ hier sagte das Modell einem Admin mit WhatsApp-Knopf, bei ihm
  // heisse er nur «Telegram» (Probe 13.11.2026).
  assert.equal(/nur «Telegram»/.test(text), false, "die Variante je Athlet steht in der Liste für alle");
  // Er geht mit JEDER Nachricht mit (gecacht, aber nicht gratis): am
  // 13.11.2026 rund 4'500 Zeichen. Wer ihn deutlich verlängert, entscheidet
  // das bewusst und hebt diese Grenze.
  assert.ok(text.length < 5000, `der Wegweiser ist auf ${text.length} Zeichen gewachsen`);
});

test("die Messenger-Zeile nennt Stand und Weg — und nie einen Knopf, den er nicht hat", () => {
  // Dieselbe Regel wie der Abschnitt im Coach-Chat: der Titel heisst nur
  // «Telegram», wenn WhatsApp weder verknüpft noch verknüpfbar ist.
  assert.match(
    ohneKommentare(lies("components/coach/CoachEinstellungen.tsx")),
    /const zeigeWhatsapp = whatsapp\.seit != null \|\| whatsapp\.verbindbar === true;[\s\S]*zeigeWhatsapp \? "Telegram und WhatsApp" : "Telegram"/,
    "der Coach-Chat benennt den Abschnitt anders — messengerZeile (lib/appWegweiser.ts) nachführen",
  );

  const offen = messengerZeile({ telegram: true, whatsapp: false, whatsappVerbindbar: true });
  assert.match(offen, /Telegram verknüpft/);
  assert.match(offen, /WhatsApp nicht verknüpft/);
  assert.match(offen, /Verknüpfen und trennen: «Coach» → «Telegram und WhatsApp»/);
  assert.match(offen, /nicht unter «Mehr» → «Verbindungen»/);
  assert.equal(/Knopf fehlt/.test(offen), false);

  const ohne = messengerZeile({ telegram: false, whatsapp: false, whatsappVerbindbar: false });
  assert.match(ohne, /Telegram nicht verknüpft/);
  assert.match(ohne, /Verknüpfen und trennen: «Coach» → «Telegram» —/, "ohne WhatsApp heisst der Abschnitt nur «Telegram»");
  assert.match(ohne, /WhatsApp kann er nicht verknüpfen/);
  assert.match(ohne, /heisst nur «Telegram»/, "das Modell nahm sonst den Abschnittsnamen aus dem Wegweiser (Probe 13.11.2026)");
  assert.equal(/→ «Telegram und WhatsApp»/.test(ohne), false, "verweist auf einen Abschnitt, den er so nicht sieht");
  // Mit „noch nicht“ versprach das Modell „das kommt erst später“ (Probe 13.11.2026).
  assert.equal(/noch nicht|später|bald/.test(ohne), false, "die Zeile deutet einen Zeitpunkt an, den niemand zugesagt hat");

  // Schon verknüpft, auch ohne Freigabe: der Abschnitt zeigt WhatsApp (zum Trennen).
  const verknuepft = messengerZeile({ telegram: false, whatsapp: true, whatsappVerbindbar: false });
  assert.match(verknuepft, /WhatsApp verknüpft/);
  assert.match(verknuepft, /«Telegram und WhatsApp»/);
  assert.equal(/Knopf fehlt/.test(verknuepft), false);
});

// ── IM KONTEXT: DIESELBE REGEL WIE DER KNOPF ────────────────────────────────
// lib/messengerKanaele.ts: WhatsApp nur mit Zugangsdaten, und dann für Admins
// (zum Testen) oder mit WHATSAPP_FREIGEGEBEN=1 für alle.
const WA = ["WHATSAPP_TOKEN", "WHATSAPP_PHONE_NUMBER_ID", "WHATSAPP_APP_SECRET"];
function umgebung({ eingerichtet, fuerAlle }) {
  for (const n of WA) {
    if (eingerichtet) process.env[n] = "x";
    else delete process.env[n];
  }
  if (fuerAlle) process.env.WHATSAPP_FREIGEGEBEN = "1";
  else delete process.env.WHATSAPP_FREIGEGEBEN;
}

function block(role, apps) {
  const t = buildAthleteContext({
    profile: {
      userId: "test", sport: "laufsport", level: "amateur", goal: null, city: null,
      weeklyGoalHours: null, constraints: null, preferences: null, methodologyPreference: null,
      memberSince: new Date("2026-01-05T00:00:00Z"), coachIntroCompleted: true,
      performanceSettings: null, timezone: "Europe/Zurich", role,
    },
    memory: [], activities: [], healthDays: [], races: [], plan: [],
    verbundeneApps: new Set(apps),
  });
  const ab = t.indexOf("## Verbundene Apps");
  assert.ok(ab >= 0, "der Block «Verbundene Apps» fehlt");
  const ende = t.indexOf("\n## ", ab + 5);
  return t.slice(ab, ende < 0 ? undefined : ende);
}

test("im Kontext steht die Messenger-Zeile unter «Verbundene Apps» und folgt Einrichtung und Rolle", () => {
  umgebung({ eingerichtet: true, fuerAlle: false });
  const athlet = block("user", ["garmin", "telegram"]);
  assert.match(athlet, /Messenger: Telegram verknüpft\./);
  assert.match(athlet, /→ «Telegram» —/);
  assert.match(athlet, /WhatsApp kann er nicht verknüpfen/, "vor der Freigabe sieht ein Athlet keinen WhatsApp-Knopf");

  for (const role of ["admin", "mitgruender"]) {
    const admin = block(role, ["garmin"]);
    assert.match(admin, /WhatsApp nicht verknüpft/, `${role}: darf WhatsApp zum Testen verknüpfen`);
    assert.match(admin, /→ «Telegram und WhatsApp»/);
  }

  umgebung({ eingerichtet: true, fuerAlle: true });
  const frei = block("user", ["strava"]);
  assert.match(frei, /Telegram nicht verknüpft, WhatsApp nicht verknüpft/);
  assert.equal(/Knopf fehlt/.test(frei), false);

  umgebung({ eingerichtet: false, fuerAlle: true });
  assert.match(block("admin", []), /WhatsApp kann er nicht verknüpfen/, "ohne Zugangsdaten kann niemand WhatsApp verknüpfen, auch kein Admin");

  // Verknüpft bleibt verknüpft, auch wenn sich keiner mehr neu verknüpfen kann.
  assert.match(block("user", ["whatsapp"]), /WhatsApp verknüpft/);
  umgebung({ eingerichtet: false, fuerAlle: false });
});
