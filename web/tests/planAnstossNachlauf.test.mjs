// Ein Anstoss zum Neuaufbau geht nie verloren (lib/planAnstoss.ts, 30.11.2026).
//
// Konto 9bb8c1ed, 30.11.2026: zehn Aenderungen der Sportarten auf /profil. Die 90-Sekunden-
// Sperre verwarf die Klicks nach dem ersten, waehrend der laufende Neuaufbau seine Eingaben
// schon gelesen hatte: ein reiner Velo-Plan, dann ein reiner Laufplan, und das Wieder-Ankreuzen
// ging verloren. Dieselbe Sperre verschluckte einen Auftrag aus dem Chat.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { naechsterAnstossSchritt, nimmAnstossAuf, ANSTOSS_RUHE_MS, ANSTOSS_TAKT_MS } = await import("../lib/planAnstoss.ts");

const T = Date.UTC(2026, 10, 30, 16, 35);
const d = (ms) => (ms == null ? null : new Date(ms));
const lage = ({ sperre = null, anker = null, einst = null, fehler = null } = {}) => ({ sperreSeit: d(sperre), anker: d(anker), einstellungenAm: d(einst), fehlerAm: d(fehler) });
const o = (jetzt, seit = null) => ({ jetzt, sperreGiltMs: 600_000, laufNachAnstossSeit: seit });

test("erledigt erst ein Lauf, der NACH dem Anstoss gelesen hat", () => {
  assert.deepEqual(naechsterAnstossSchritt(lage({ anker: T + 1 }), T, o(T + 50_000)), { art: "erledigt" });
  // Dieselbe Millisekunde reicht nicht: lieber einmal zu viel geplant als eine Aenderung verloren.
  assert.notEqual(naechsterAnstossSchritt(lage({ anker: T }), T, o(T + 50_000)).art, "erledigt");
});

test("ein laufender Lauf: warten — und merken, ob er nach dem Anstoss begann", () => {
  assert.deepEqual(naechsterAnstossSchritt(lage({ sperre: T - 5_000 }), T, o(T + 1_000)), { art: "warten", ms: ANSTOSS_TAKT_MS, grund: "lauf", nachDemAnstoss: false, sperreSeit: T - 5_000 });
  assert.deepEqual(naechsterAnstossSchritt(lage({ sperre: T + 2_000 }), T, o(T + 3_000)), { art: "warten", ms: ANSTOSS_TAKT_MS, grund: "lauf", nachDemAnstoss: true, sperreSeit: T + 2_000 });
  // Eine abgelaufene Sperre (der Lauf starb ohne Freigabe) haelt nicht auf.
  assert.equal(naechsterAnstossSchritt(lage({ sperre: T - 700_000 }), T, o(T + 1_000)).art, "planen");
});

test("der Neuaufbau nach dem Anstoss ist gescheitert: kein zweiter Versuch von hier", () => {
  // Er begann T+2 s und schrieb seinen Fehler T+50 s — der Versuch steht seit seinem Beginn.
  assert.deepEqual(naechsterAnstossSchritt(lage({ anker: T - 60_000, fehler: T + 50_000 }), T, o(T + 60_000, T + 2_000)), { art: "verpasst" });
});

test("eine Sperre ohne Neuaufbau (Saat des Standardplans, Wochenplanung ohne Arbeit): der Anstoss plant selbst", () => {
  // Review 30.11.2026: "Einrichtung abgeschlossen" stoesst an, das Dashboard saet im selben Moment
  // den Standardplan unter derselben Sperre — kein Anker, kein Fehler. Vorher hiess das "verpasst",
  // und der erste Plan des Coachs blieb bis zur Planpflege aus.
  assert.equal(naechsterAnstossSchritt(lage({ anker: null }), T, o(T + 60_000, T + 2_000)).art, "planen");
  // Ein alter Fehler (vor dem Beginn dieses Laufs) zaehlt nicht.
  assert.equal(naechsterAnstossSchritt(lage({ anker: T - 60_000, fehler: T - 30_000 }), T, o(T + 60_000, T + 2_000)).art, "planen");
  // Ohne gesehenen Lauf nach dem Anstoss zaehlt auch ein frischer Fehler nicht — er gehoert einem Lauf von davor.
  assert.equal(naechsterAnstossSchritt(lage({ anker: T - 60_000, fehler: T + 1_000 }), T, o(T + 60_000)).art, "planen");
});

test("solange auf /profil geklickt wird, wartet er auf Ruhe", () => {
  const s = naechsterAnstossSchritt(lage({ einst: T - 5_000 }), T, o(T));
  assert.equal(s.art, "warten");
  assert.equal(s.grund, "ruhe");
  assert.equal(s.ms, ANSTOSS_RUHE_MS - 5_000);
  assert.equal(naechsterAnstossSchritt(lage({ einst: T - ANSTOSS_RUHE_MS }), T, o(T)).art, "planen");
});

test("Anstoesse im selben Prozess fahren mit: Freigabe und Direktweg zaehlen, der spaeteste Zeitpunkt gilt", () => {
  const a = { quellen: ["Sportarten geändert: Radsport neu"], forcePush: false, direktErzwingen: false, klein: false, angestossenUm: T };
  const b = nimmAnstossAuf(a, { quelle: "vom Coach im Gespräch angepasst", forcePush: true, direktErzwingen: false, klein: false, angestossenUm: T + 400 });
  assert.deepEqual(b, { quellen: ["Sportarten geändert: Radsport neu", "vom Coach im Gespräch angepasst"], forcePush: true, direktErzwingen: false, klein: false, angestossenUm: T + 400 });
  assert.equal(nimmAnstossAuf(b, { quelle: "vom Coach im Gespräch angepasst", forcePush: false, direktErzwingen: true, klein: false, angestossenUm: T + 100 }).angestossenUm, T + 400);
});

test("Was er im Gespräch dazu gesagt bekommt, fährt mit: jeder Grund einmal, und ein Klick bringt keinen", () => {
  const leer = { quellen: [], forcePush: false, direktErzwingen: false, klein: true, angestossenUm: T };
  const klick = { quelle: "Einstellungen gespeichert", forcePush: false, direktErzwingen: false, klein: false, angestossenUm: T, grund: null };
  const knie = { ...klick, quelle: "Beschwerde «linkes Knie»: pause", grund: "Du hast mir von einer Beschwerde erzählt." };
  const kalender = { ...klick, quelle: "Wettkampf abgesagt", grund: "In deinem Kalender hat sich etwas geändert." };
  assert.equal("gruende" in nimmAnstossAuf(leer, klick), false, "ohne Grund bleibt der Neuaufbau still");
  const alle = [klick, knie, knie, kalender, klick].reduce(nimmAnstossAuf, leer);
  assert.deepEqual(alle.gruende, [knie.grund, kalender.grund]);
});

// ── DIE UMPLANUNG EINER WOCHE (lib/umplanungAblauf.ts) ──────────────────────

test("eine umgeplante Woche erledigt nur einen kleinen Anstoss — ein grosser wartet auf den Neuaufbau", () => {
  const woche = { ...lage({ anker: T - 60_000 }), umgeplantAm: new Date(T + 1_000) };
  assert.equal(naechsterAnstossSchritt(woche, T, { ...o(T + 60_000), klein: true }).art, "erledigt");
  // Neue Einstellungen, ein neues Rennen: das kennt die Woche nicht. Sonst waere der Wunsch still weg.
  assert.equal(naechsterAnstossSchritt(woche, T, o(T + 60_000)).art, "planen");
  // Ein Stand von davor erledigt nichts, ein Neuaufbau danach erledigt beides.
  assert.equal(naechsterAnstossSchritt({ ...woche, umgeplantAm: new Date(T) }, T, { ...o(T + 60_000), klein: true }).art, "planen");
  assert.equal(naechsterAnstossSchritt(lage({ anker: T + 1_000 }), T, { ...o(T + 60_000), klein: true }).art, "erledigt");
});

test("klein bleibt ein Anstoss nur, solange alle klein sind, die mitfahren", () => {
  const klein = { quellen: ["Fahrtag abgesagt"], forcePush: false, direktErzwingen: false, klein: true, angestossenUm: T };
  const dazu = (kleinDazu) => nimmAnstossAuf(klein, { quelle: "x", forcePush: false, direktErzwingen: false, klein: kleinDazu, angestossenUm: T + 1 }).klein;
  assert.equal(dazu(true), true);
  assert.equal(dazu(false), false);
  assert.equal(nimmAnstossAuf({ ...klein, klein: false }, { quelle: "x", forcePush: false, direktErzwingen: false, klein: true, angestossenUm: T + 1 }).klein, false);
});

/**
 * Spielt Klicks und Anstoesse in virtueller Zeit durch: jeder Klick schreibt die Einstellungen
 * und stoesst an (1 ms danach), jeder Anstoss folgt naechsterAnstossSchritt, ein Neuaufbau liest
 * den Stand beim Start und braucht `dauerMs`. Wie die Route: wer planen will, waehrend ein anderer
 * die Sperre hat, wartet einen Takt (laeuftBereits).
 */
function simuliere(klicks, dauerMs = 40_000, saaten = []) {
  const db = { sperreSeit: null, anker: null, einstellungenAm: null };
  let zustand = null;
  let lauf = null;
  // Eine Saat des Standardplans: haelt die Sperre kurz, ohne Anker und ohne Fehler.
  let saat = null;
  const offeneSaaten = [...saaten];
  const laeufe = [];
  const warter = klicks.map((k) => ({ angestossenUm: k.t + 1, wach: k.t + 1, seit: null, ende: null }));
  let ki = 0;
  for (let schritte = 0; schritte < 100_000; schritte++) {
    const zeiten = [];
    if (ki < klicks.length) zeiten.push(klicks[ki].t);
    if (lauf) zeiten.push(lauf.ende);
    if (saat) zeiten.push(saat.ende);
    if (offeneSaaten.length > 0) zeiten.push(offeneSaaten[0].t);
    for (const w of warter) if (!w.ende) zeiten.push(w.wach);
    if (zeiten.length === 0) break;
    const jetzt = Math.min(...zeiten);
    while (ki < klicks.length && klicks[ki].t === jetzt) {
      zustand = klicks[ki].zustand;
      db.einstellungenAm = jetzt;
      ki++;
    }
    if (lauf && lauf.ende === jetzt) {
      db.anker = lauf.start;
      db.sperreSeit = null;
      laeufe.push(lauf);
      lauf = null;
    }
    if (saat && saat.ende === jetzt) {
      db.sperreSeit = null;
      saat = null;
    }
    while (offeneSaaten.length > 0 && offeneSaaten[0].t === jetzt) {
      const n = offeneSaaten.shift();
      // Wie beanspruchePlanNeuplanung: nur, wenn frei.
      if (db.sperreSeit == null) {
        db.sperreSeit = jetzt;
        saat = { ende: jetzt + n.dauerMs };
      }
    }
    for (const w of warter) {
      if (w.ende || w.wach !== jetzt) continue;
      const s = naechsterAnstossSchritt(lage({ sperre: db.sperreSeit, anker: db.anker, einst: db.einstellungenAm }), w.angestossenUm, o(jetzt, w.seit));
      if (s.art === "erledigt" || s.art === "verpasst") {
        w.ende = s.art;
      } else if (s.art === "warten") {
        if (s.grund === "lauf" && s.nachDemAnstoss) w.seit = Math.max(w.seit ?? 0, s.sperreSeit);
        w.wach = jetzt + s.ms;
      } else if (db.sperreSeit != null) {
        w.wach = jetzt + ANSTOSS_TAKT_MS;
      } else {
        db.sperreSeit = jetzt;
        lauf = { start: jetzt, ende: jetzt + dauerMs, gelesen: zustand };
        w.ende = "geplant";
      }
    }
  }
  return { laeufe, warter, zustand };
}

test("die Klicks vom 30.11.: jeder Neuaufbau liest einen ruhigen Stand, der letzte den Endstand", () => {
  // Die Zeitpunkte der zehn POST /profil aus den Vercel-Logs (Sekunden nach 16:35:28.668 UTC).
  const sek = [0, 0.566, 1.155, 3.459, 10.397, 66.561, 129.702, 138.343, 652.673, 654.264];
  const klicks = sek.map((s, i) => ({ t: T + Math.round(s * 1000), zustand: `Stand ${i + 1}` }));
  const r = simuliere(klicks);
  assert.ok(r.warter.every((w) => w.ende === "erledigt" || w.ende === "geplant"), JSON.stringify(r.warter));
  assert.deepEqual(
    r.laeufe.map((l) => l.gelesen),
    ["Stand 5", "Stand 6", "Stand 8", "Stand 10"],
    "vier Neuaufbauten, jeder nach einer Ruhe — keiner mit einem Zwischenstand aus einem Buendel",
  );
  // Jeder Anstoss ist von einem Lauf gedeckt, der NACH ihm las.
  for (const w of r.warter) assert.ok(r.laeufe.some((l) => l.start > w.angestossenUm - 1), `${w.angestossenUm}`);
});

test("die Saat des Standardplans haelt die Sperre waehrend des Wartens: der erste Plan entsteht trotzdem", () => {
  // "Einrichtung abgeschlossen" um T, das Dashboard saet T+19 s fuer 1.5 s — der Nachlauf wacht nach
  // der Ruhe (T+20 s) mitten in der Saat auf und sieht ihre Sperre. Vorher: "verpasst", kein Plan
  // bis zur Planpflege.
  const r = simuliere([{ t: T, zustand: "eingerichtet" }], 40_000, [{ t: T + 19_000, dauerMs: 1_500 }]);
  assert.ok(r.warter[0].seit != null, "der Nachlauf hat die Sperre der Saat gesehen");
  assert.equal(r.warter[0].ende, "geplant");
  assert.deepEqual(r.laeufe.map((l) => l.gelesen), ["eingerichtet"]);
});

test("ein Auftrag aus dem Chat waehrend eines laufenden Neuaufbaus kommt direkt danach dran", () => {
  const r = simuliere([
    { t: T, zustand: "Profil" },
    { t: T + 25_000, zustand: "Profil + Wunsch aus dem Chat" },
  ]);
  assert.deepEqual(r.laeufe.map((l) => l.gelesen), ["Profil", "Profil + Wunsch aus dem Chat"]);
});

test("Waechter: ein eigener Anstoss wird nie verworfen, der Nachlauf entscheidet", () => {
  const src = readFileSync(new URL("../lib/plan.ts", import.meta.url), "utf8").replace(/\/\/.*$/gm, "");
  const start = src.indexOf("export function deferPlanRegeneration(");
  const ende = src.indexOf("export async function planeNachAnstoss(", start);
  const defer = src.slice(start, ende);
  assert.ok(start >= 0 && ende > start);
  // Der eigene Anstoss vermerkt nur — die bedingte Reservierung gilt allein fuer den fremden.
  assert.match(defer, /if \(mindestabstandMs > 0\) \{\s*const frei = await beanspruchePlanAnstoss\(userId, mindestabstandMs\);/);
  assert.match(defer, /await vermerkePlanAnstoss\(userId\);/);
  assert.match(defer, /angestossenUm: anstoss\.angestossenUm,/, "der Zeitpunkt geht mit an die Route");
  assert.match(defer, /mindestabstandMs = 0,/, "der Standard ist kein Mindestabstand");
  // Der Nachlauf wartet auf den laufenden Neuaufbau, statt am "laeuftBereits" zu scheitern.
  const nachlauf = src.slice(ende, src.indexOf("\n}\n", ende));
  assert.match(nachlauf, /naechsterAnstossSchritt\(/);
  assert.match(nachlauf, /if \("laeuftBereits" in r && r\.laeuftBereits\) \{[\s\S]{0,200}setTimeout\(res, ANSTOSS_TAKT_MS\)\);\s*continue;/, "nach laeuftBereits ein Takt Pause, dann warten");
  assert.match(nachlauf, /syncPlanToWatch\(userId, \{ garminFreigabe: true \}\)/, "die Freigabe fuer die Uhr geht nicht verloren");
  // Ein Aussetzer der Datenbank beim Nachsehen beendet das Warten nicht (Review 30.11.2026).
  assert.match(nachlauf, /try \{\s*lage = await ladeAnstossLage\(userId\);\s*\} catch \(err\) \{[\s\S]{0,600}setTimeout\(r, ANSTOSS_TAKT_MS\)\);\s*continue;/, "Blick gescheitert: einen Takt warten, weiter");
  // Aufgegeben wird nur nach einem Fehler des Laufs nach dem Anstoss — die Saat des Standardplans ist keiner.
  assert.match(nachlauf, /laufNachAnstossSeit = Math\.max\(laufNachAnstossSeit \?\? 0, schritt\.sperreSeit\)/);

  const route = readFileSync(new URL("../app/api/internal/plan-regenerate/route.ts", import.meta.url), "utf8");
  assert.match(route, /typeof body\.angestossenUm === "number"[\s\S]{0,200}planeNachAnstoss\(body\.userId/);
});
