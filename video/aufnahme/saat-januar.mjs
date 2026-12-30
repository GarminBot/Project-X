// Das Demo-Konto «Lea Brunner» fuer die Produkt-Anzeige (ANZEIGE.md): dieselbe
// Saat wie saat-lea.mjs, 15 Wochen spaeter (Dienstag, 12. Januar 2027) und VOR
// der Nachricht mit dem Hallenturnier. Die Nachricht tippt erst die Aufnahme,
// die Antwort und der neue Plan kommen vom echten Coach.
//   ZEITREISE_MS=… NODE_OPTIONS="--require …/zeitreise.cjs" node aufnahme/saat-januar.mjs
// Nur lokale Datenbank (Sperre in saat-lea.mjs). Alles erfunden.
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

const quelle = fileURLToPath(new URL("./saat-lea.mjs", import.meta.url));
const ziel = fileURLToPath(new URL("./.saat-januar.tmp.mjs", import.meta.url));
let t = readFileSync(quelle, "utf8").replace(/\r\n/g, "\n");

const TAG = 86400000;
const spaeter = (iso) => new Date(Date.parse(iso + "T12:00:00Z") + 105 * TAG).toISOString().slice(0, 10);
t = t.replace(/\b20\d\d-\d\d-\d\d\b/g, spaeter);

/** Jede Ersetzung muss genau treffen: aendert sich die Vorlage, bricht der Lauf statt still falsch zu saeen. */
const tausche = (alt, neu) => {
  const n = t.split(alt).length - 1;
  if (n !== 1) throw new Error(`Vorlage geaendert: ${n} Treffer fuer ${String(alt).slice(0, 70)}`);
  t = t.replace(alt, () => neu);
};
const zeile = (anfang, neu) => {
  const treffer = t.split("\n").filter((z) => z.trimStart().startsWith(anfang));
  if (treffer.length !== 1) throw new Error(`Vorlage geaendert: ${treffer.length} Zeilen mit ${anfang}`);
  t = t.replace(treffer[0], () => neu);
};

tausche("h - 2, m)", "h - 1, m)"); // Winterzeit
tausche("const kal = randomUUID();", 'const kal = "f1a7e000-0000-4000-8000-000000000001";'); // feste Kennung: ein gesicherter Stand passt nach jeder neuen Saat
tausche('"Halbmarathon im November unter 1:45"', '"Halbmarathon im März unter 1:45"');
// Ohne Strava und Telegram: das Konto braucht beide nicht, und nichts soll nach draussen.
tausche("if (!stravaVorhanden) {", 'await c.query("delete from connections where user_id=$1 and provider in (\'strava\',\'telegram\')", [U]);\n    if (false) {');
tausche("if (!telegramVorhanden) {", "if (false) {");
// Der Plan VOR der Nachricht: Kraft am Freitag, Velo am Samstag, langer Lauf am Sonntag.
zeile('P(plus(HEUTE, 3), "Rennrad locker"', '    P(plus(HEUTE, 3), "Kraft und Rumpf", "kraft", 40, { start: "18:30", detail: "Kniebeuge, Ausfallschritte, Rumpf. 3 Sätze." });');
zeile('P(plus(HEUTE, 4), "Fussballturnier Verein"', '    P(plus(HEUTE, 4), "Rennrad locker", "z1z2", 90, { start: "09:00", detail: "90 Min Zone 2, Trittfrequenz über 85." });');
zeile('P(plus(HEUTE, 5), "Longrun 80 Min"', '    P(plus(HEUTE, 5), "Longrun 100 Min", "z1z2", 100, { start: "08:30", detail: "100 Min ruhig, flach, Puls unter 150. Verpflegung ab Minute 45.", watch: "pushed" });');
zeile('["Fussballturnier Verein", plus(HEUTE, 4)', "");
// Frage, Antwort und Quittung in drei verschiedenen Minuten, sonst steht die «6» unter der Quittung.
zeile('[plus(HEUTE, -2), "11:23", "user", "6"]', '      [plus(HEUTE, -2), "11:22", "user", "6"],');
// Der Chat endet mit dem Morgen.
zeile('[HEUTE, "06:52", "assistant"', '      [HEUTE, "06:52", "assistant", "Guten Morgen Lea. 7.7 h Schlaf, Ruhepuls 51, HRV 68: die Nacht passt.\\n\\nHeute früh 45 Minuten locker, am Abend der Lauftreff um 19:00. Dazwischen liegt die Sitzung um 14 Uhr, iss davor richtig. Die Intervalle kommen am Donnerstag."],');
for (const a of ['[HEUTE, "12:10", "user"', '[HEUTE, "12:11", "assistant"', '[HEUTE, "12:40", "user"', '[HEUTE, "12:41", "assistant"', '[HEUTE, "16:02", "user"', '[HEUTE, "16:03", "assistant"']) zeile(a, "");
// ── Wer spielt mit? FIGUR=lea (Produkt-Anzeige, Film C) | hotel (Lea) | jan (schlecht geschlafen) | mia (erkältet) ──
const FIGUR = process.env.FIGUR ?? "lea";
const morgen = (text) => { const z = t.split("\n").filter((x) => x.trimStart().startsWith('[HEUTE, "06:52", "assistant"')); if (z.length !== 1) throw new Error("Morgennachricht"); t = t.replace(z[0], () => `      [HEUTE, "06:31", "assistant", ${JSON.stringify(text)}],`); };
const person = (vorname, name, sex, cm, kg) => {
  t = t.replaceAll("Lea Brunner", name).replaceAll("Guten Morgen Lea", "Guten Morgen " + vorname);
  tausche("height_cm=168, sex='w'", `height_cm=${cm}, sex='${sex}'`);
  if (kg) { tausche("r1(zw(61.2, 62.0))", `r1(zw(${kg - 0.4}, ${kg + 0.4}))`); tausche("weightKg: 61.6", `weightKg: ${kg}`); }
};
/** Die letzte Nacht: Stunden, Ruhepuls, HRV, Body Battery, Bereitschaft. */
const nacht = (h, rhr, hrv, akku, bereit) => {
  t = t.replaceAll("i === 0 ? 7.7 : schlaf", `i === 0 ? ${h} : schlaf`);
  tausche("const schlaf = r1(zw(6.7, 7.9) + (wochenende ? 0.5 : 0));", `const gezogen = r1(zw(6.7, 7.9) + (wochenende ? 0.5 : 0)), schlaf = i === 0 ? ${h} : gezogen;`);
  tausche("i === 0 ? 51 : rz(49, 54)", `i === 0 ? ${rhr} : rz(49, 54)`); tausche("i === 0 ? 68 : rz(58, 74)", `i === 0 ? ${hrv} : i < 5 ? rz(65, 72) : rz(58, 74)`);
  tausche("i === 0 ? 88 : rz(58, 96)", `i === 0 ? ${akku} : rz(58, 96)`);
  tausche('readinessScore: 74, readinessLevel: "HIGH", readinessFeedback: "Gute Erholung, moderate Belastung der letzten Tage."', `readinessScore: ${bereit}, readinessLevel: "LOW", readinessFeedback: "Kurze Nacht, tiefe HRV."`);
  tausche("restingHr: 51", `restingHr: ${rhr}`);
};
if (FIGUR !== "lea") {
  // Halb sieben: heute ist noch nichts gelaufen und nichts gegessen.
  zeile("Object.assign(heute, {", "    akt.splice(akt.indexOf(heute), 1);");
  for (const a of ['[HEUTE, "07:40", "Foto"', '[HEUTE, "12:35", "Foto"', '[HEUTE, "15:30", "Chat"']) zeile(a, "");
}
if (FIGUR === "hotel") {
  // Lea ist unterwegs: der Lauftreff von heute faellt aus.
  zeile('P(HEUTE, "Lauftreff"', '    P(HEUTE, "Lauftreff", "fix", 60, { slot: "pm", start: "19:00", detail: "Lauftreff Winterthur, Tempo nach Gruppe.", pinned: true, outcome: "ausgefallen", outcomeNote: "unterwegs" });');
  tausche('"Teamsitzung", "Winterthur"', '"Workshop", "Bern"');
  morgen("Guten Morgen Lea. 7.7 h Schlaf, Ruhepuls 51, HRV 68: gut erholt.\n\nHeute früh 45 Minuten locker, der Lauftreff fällt aus. Am Donnerstag kommen die Intervalle, am Samstag 90 Minuten Rad.");
} else if (FIGUR === "mia") {
  person("Mia", "Mia Steiner", "w", 170, 60);
  nacht(6.1, 59, 47, 41, 33);
  morgen("Guten Morgen Mia. 6.1 h Schlaf, Ruhepuls 59, HRV 47: Der Puls liegt acht Schläge über deinem Üblichen.\n\nHeute früh nur locker, 45 Minuten. Wie fühlst du dich?");
} else if (FIGUR === "jan") {
  person("Jan", "Jan Keller", "m", 181, 74);
  nacht(4.9, 58, 44, 27, 24);
  // Bei Jan liegen die Intervalle am Dienstag, kein Lauftreff. Es ist halb sieben, heute ist noch nichts gelaufen.
  t = t.replaceAll('title: "Lauftreff Winterthur", type: "running"', 'title: "Intervalle 6x800m", type: "running"').replaceAll('w % 2 ? "Intervalle 5x1000m" : "Intervalle 6x800m"', '"Dauerlauf mit Steigerungen"');
  zeile('if (w === "Di") { P(t, "Lockerer Dauerlauf"', '      if (w === "Di") P(t, "Intervalle 6x800m", "hit", 55, { start: "18:00", detail: "15 Min ein, 6x800 m in 3:30 mit 2 Min Trab, 10 Min aus." });');
  zeile('if (w === "Do") P(t, "Intervalle 6x800m"', '      if (w === "Do") P(t, "Lockerer Dauerlauf", "z1z2", 45, { start: "07:00", detail: "45 Min Zone 2, Puls unter 145, flach." });');
  zeile('P(HEUTE, "Lockerer Dauerlauf"', '    P(HEUTE, "Intervalle 6x800m", "hit", 55, { start: "18:00", detail: "15 Min ein, 6x800 m in 3:30 mit 2 Min Trab, 10 Min aus. Ziel Puls 166 bis 176.", watch: "pushed" });');
  zeile('P(HEUTE, "Lauftreff"', "");
  zeile('P(plus(HEUTE, 2), "Intervalle 6x800m"', '    P(plus(HEUTE, 2), "Lockerer Dauerlauf", "z1z2", 45, { start: "07:00", detail: "45 Min Zone 2, Puls unter 145, flach.", watch: "pushed" });');
  zeile('P(plus(HEUTE, 7), "Lockerer Dauerlauf"', '    P(plus(HEUTE, 7), "Intervalle 5x1000m", "hit", 55, { start: "18:00", detail: "15 Min ein, 5x1000 m mit 2 Min Trab, 10 Min aus." });');
  zeile('P(plus(HEUTE, 7), "Lauftreff"', "");
  zeile('{ tag: "Di", rolle: "fix"', '        { tag: "Di", rolle: "schluessel", anker: true },');
  zeile('{ tag: "Do", rolle: "schluessel"', '        { tag: "Do", rolle: "grundlage" },');
  zeile("wortlaut:", '      wortlaut: "Montag frei, Dienstag die harte Einheit, Donnerstag locker, samstags Rad, sonntags der Longrun.",');
  zeile("trainingSummary:", '        trainingSummary: "Laut Plan vorgesehen: Intervalle 6x800m, 55 Min (18:00).",');
  zeile("rationale: \"Zwei Einheiten", '        rationale: "Eine harte Einheit am Abend: der Bedarf liegt 350 kcal über dem ruhigen Tag.",');
  zeile("trainingKey:", "        trainingKey: `${HEUTE}:intervalle55`,");
  zeile('["chat", "Lauftreff dienstags', "");
  tausche("for (const m of mahl) {", "for (const m of []) {"); // Leas Mahlzeiten passen nicht zu Jan
  tausche("Dienstag der lockere Lauf und abends der Lauftreff.", "Dienstag kommen die Intervalle.");
  t = t.replaceAll("Nach dem Lauftreff noch etwas Protein.", "Nach dem Training noch etwas Protein.");
  morgen("Guten Morgen Jan. 4.9 h Schlaf, Ruhepuls 58, HRV 44: Das war eine kurze Nacht.\n\nHeute Abend stehen die Intervalle im Plan, 6x800 m. Wie fühlst du dich?");
} else if (FIGUR !== "lea") throw new Error("FIGUR: lea, hotel, jan oder mia");
t = t.replaceAll("es wird warm heute", "auch im Winter").replaceAll("Rennrad Thurtal", "Rennrad Rolle");

writeFileSync(ziel, t);
try {
  await import(pathToFileURL(ziel).href);
} finally {
  rmSync(ziel, { force: true });
}
