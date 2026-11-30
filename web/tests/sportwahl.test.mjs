// Haupt- und Zweitsportart nach einer Wahl (lib/sportwahl.ts, 30.11.2026).
//
// Konto 9bb8c1ed: Radsport als Hauptsportart, Laufsport unter «Dazu noch». Wer auf /profil
// Laufsport zur Hauptsportart machte, verlor Radsport ganz — fuer einen Moment hatte das Profil
// nur Laufen, und genau dann baute die App einen reinen Laufplan. Jetzt tauschen die beiden.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { sportartenNachWahl, sportMenge, SPORTWECHSEL_FOLGE_MS } = await import("../lib/sportwahl.ts");

test("eine Zweitsportart wird Hauptsportart: die bisherige rueckt an ihre Stelle (nach der Einrichtung)", () => {
  const r = sportartenNachWahl({ altSport: "radsport", altZweit: ["laufsport"], neuSport: "laufsport", tauschen: true });
  assert.deepEqual(r, { sport: "laufsport", secondarySports: ["radsport"], getauscht: true });
  // Die Reihenfolge der uebrigen bleibt, die alte Hauptsportart steht, wo die neue stand.
  const lang = sportartenNachWahl({ altSport: "radsport", altZweit: ["mtb", "laufsport", "fitness"], neuSport: "laufsport", tauschen: true });
  assert.deepEqual(lang.secondarySports, ["mtb", "radsport", "fitness"]);
  // Die Menge bleibt: das ist kein Sportwechsel.
  assert.deepEqual([...sportMenge(lang.sport, lang.secondarySports)].sort(), ["fitness", "laufsport", "mtb", "radsport"]);
});

test("eine Hauptsportart, die keine Zweitsportart war, ersetzt die alte — das ist ein Wechsel", () => {
  const r = sportartenNachWahl({ altSport: "fussball", altZweit: ["radsport"], neuSport: "laufsport", tauschen: true });
  assert.deepEqual(r, { sport: "laufsport", secondarySports: ["radsport"], getauscht: false });
});

test("in der Einrichtung tauscht nichts: die alte Hauptsportart ist dort vielleicht nur die Vorgabe der Spalte", () => {
  const r = sportartenNachWahl({ altSport: "laufsport", altZweit: ["radsport"], neuSport: "radsport", tauschen: false });
  assert.deepEqual(r, { sport: "radsport", secondarySports: [], getauscht: false });
});

test("wer die Zweitsportarten selbst mitschickt, bekommt genau sie — ohne die Hauptsportart und ohne Doppel", () => {
  assert.deepEqual(sportartenNachWahl({ altSport: "radsport", altZweit: ["laufsport"], neuSport: "laufsport", neuZweit: [], tauschen: true }), {
    sport: "laufsport",
    secondarySports: [],
    getauscht: false,
  });
  // Nur die Zweitsportarten: die Hauptsportart faellt heraus, Doppel auch (das Werkzeug konnte beides).
  assert.deepEqual(sportartenNachWahl({ altSport: "laufsport", altZweit: [], neuZweit: ["laufsport", "radsport", "radsport"], tauschen: true }).secondarySports, [
    "radsport",
  ]);
  // Nur die Hauptsportart, die schon Zweitsportart war, ohne Tausch-Erlaubnis: sie steht nie doppelt.
  assert.deepEqual(sportartenNachWahl({ altSport: "laufsport", altZweit: ["radsport"], neuSport: "radsport", tauschen: false }).secondarySports, []);
});

test("dieselbe Hauptsportart noch einmal gewaehlt: nichts tauscht, nichts faellt weg", () => {
  assert.deepEqual(sportartenNachWahl({ altSport: "laufsport", altZweit: ["radsport"], neuSport: "laufsport", tauschen: true }), {
    sport: "laufsport",
    secondarySports: ["radsport"],
    getauscht: false,
  });
});

test("eine Folge von Wechseln dauert eine halbe Stunde", () => {
  assert.equal(SPORTWECHSEL_FOLGE_MS, 30 * 60_000);
});

test("Waechter: /profil und das Werkzeug gehen durch die eine Regel im einzigen Schreibweg", () => {
  const repo = readFileSync(new URL("../lib/repo.ts", import.meta.url), "utf8");
  const start = repo.indexOf("export async function updateAthleteProfile(");
  const ende = repo.indexOf("export type ProfilSchreibErgebnis", start);
  const rumpf = repo.slice(start, ende);
  assert.match(rumpf, /sportartenNachWahl\(\{[\s\S]{0,300}tauschen: !!alt\.setupCompletedAt/, "der Tausch haengt an der Einrichtung");
  assert.match(rumpf, /sportwechselBuendeln\(/, "das Ereignis ist die Netto-Aenderung der Folge");
  assert.match(rumpf, /skelettNachSportwechselFolge\(/, "das Skelett rechnet vom Stand vor der Folge");

  const actions = readFileSync(new URL("../lib/actions.ts", import.meta.url), "utf8").replace(/\/\/.*$/gm, "");
  const sport = actions.slice(actions.indexOf('case "sport": {'), actions.indexOf('case "level": {'));
  // /profil schickt die Zweitsportarten NICHT mit — sonst taete der Tausch nichts.
  assert.doesNotMatch(sport, /secondarySports/, "patchProfil('sport') schickt keine eigene Liste der Zweitsportarten");
  assert.match(sport, /planeNachSportwechsel\(user\.sub, r\)/);
});

test("Waechter: ohne neue Hauptsportart schreibt updateAthleteProfile `sport` nicht mit (kein verlorenes Update)", () => {
  // Review 30.11.2026: ein Schreiben NUR der Zweitsportarten schrieb den eben gelesenen `sport` mit —
  // eine gleichzeitige Aenderung durch das Werkzeug des Coachs haette er zurueckgesetzt.
  const src = readFileSync(new URL("../lib/repo.ts", import.meta.url), "utf8");
  assert.match(src, /patch = \{ \.\.\.patch, \.\.\.\(patch\.sport !== undefined \? \{ sport: wahl\.sport as Sport \} : \{\}\), secondarySports: wahl\.secondarySports \};/);
});

test("Waechter: /profil zeigt nach jedem Speichern, was gespeichert ist (keine veralteten Haekchen)", () => {
  // Konto 9bb8c1ed: nach einem Wechsel der Hauptsportart stand Laufsport unter «Dazu noch»
  // angekreuzt, waehrend das Profil nur noch Radsport kannte.
  const src = readFileSync(new URL("../components/profil/Auto.tsx", import.meta.url), "utf8");
  const mehrfach = src.slice(src.indexOf("export function AutoMehrfach("));
  assert.match(mehrfach, /const serverStand = wert\.join\("\|"\);\s*const \[gesehen, setGesehen\] = useState\(serverStand\);\s*if \(gesehen !== serverStand && !laeuft\) \{\s*setGesehen\(serverStand\);\s*setGewaehlt\(wert\);\s*\}/);
  // Erst wenn nichts mehr unterwegs ist (Review 30.11.2026): `laeuft` ist der Pending-Zustand der Transition.
  assert.match(src, /const \[laeuft, starte\] = useTransition\(\);/);
  assert.match(mehrfach, /const \{ zustand, fehler, speichere, laeuft \} = useSpeichern\(feld\);/);
  const wahl = src.slice(src.indexOf("export function AutoWahl("), src.indexOf("export function AutoMehrfach("));
  assert.match(wahl, /const \[gesehen, setGesehen\] = useState\(wert\);\s*if \(gesehen !== wert && !laeuft\) \{\s*setGesehen\(wert\);\s*setGewaehlt\(wert\);\s*\}/);
  assert.match(wahl, /const \{ zustand, fehler, speichere, laeuft \} = useSpeichern\(feld\);/);
});
