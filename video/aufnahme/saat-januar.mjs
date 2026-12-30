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
t = t.replaceAll("es wird warm heute", "auch im Winter").replaceAll("Rennrad Thurtal", "Rennrad Rolle");

writeFileSync(ziel, t);
try {
  await import(pathToFileURL(ziel).href);
} finally {
  rmSync(ziel, { force: true });
}
