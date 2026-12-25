/**
 * Die Schlagzeile des Dashboards.
 *
 * Der Anlass (gemeldet, 01.09.2026): "wenn alles gemacht ist für heute nicht
 * 'kein freies fenster mehr heute'. das braucht es ja nicht mehr, sondern so
 * etwas wie 'alles gemacht heute'."
 *
 * Geprueft wird vor allem die RANGFOLGE — dass sich nie zwei Aussagen
 * widersprechen, und dass ab Rang 2 kein gruenes Angebot mehr danebensteht.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { bestimmeUrteil } from "../lib/tagesachse.ts";

const achse = (teile = {}) => ({
  von: 6,
  bis: 22,
  jetzt: 16.7,
  bloecke: [],
  stille: [],
  nachtBis: 6.9,
  zusammenfassung: "",
  ...teile,
});

const geplant = (von, bis, titel = "Longrun", unscharf = false) => ({
  art: "geplant",
  von,
  bis,
  titel,
  unscharf,
});
const gemacht = (von, bis, titel = "Longrun") => ({ art: "gemacht", von, bis, titel });
const belegt = (von, bis, titel = "Team-Workshop") => ({ art: "belegt", von, bis, titel });

const LEER = { ruhetag: false, erledigt: false };

test("DER GEMELDETE FALL: alles gemacht sagt das auch", () => {
  const u = bestimmeUrteil(achse({ bloecke: [gemacht(7, 8.5, "Longrun")] }), {
    ...LEER,
    erledigt: true,
    erledigtTitel: "Longrun",
  });
  assert.equal(u.kopf, "Alles gemacht heute");
  assert.match(u.rest, /Longrun seit 07:00/);
  assert.equal(u.fenster, null, "kein gruenes Angebot an einem erledigten Tag");
});

test("und NICHT mehr 'kein freies Fenster', wenn nichts mehr aussteht", () => {
  const u = bestimmeUrteil(achse({ jetzt: 21.5, bloecke: [gemacht(7, 8.5)] }), { ...LEER, erledigt: true });
  assert.doesNotMatch(u.kopf + u.rest, /Fenster/);
});

test("eine AUFGEZEICHNETE laufende Einheit schlaegt alles andere", () => {
  const u = bestimmeUrteil(achse({ jetzt: 17.5, bloecke: [gemacht(17, 18.5, "Intervalle")] }), {
    ...LEER,
    wettkampf: { name: "Stadtlauf" },
    ueberlastung: { level: "reduzieren", grund: "Deine Form fällt." },
  });
  assert.equal(u.kopf, "Intervalle läuft");
  assert.equal(u.fenster, null);
});

test("SKEPTIKER: ein GEPLANTER Block behauptet nicht, dass gerade trainiert wird", () => {
  // Gemeldet: eine Planzeile mit Startzeit 19:30 liess das Dashboard um 20:00
  // "Fussballtraining laeuft" sagen — auch wenn der Athlet auf dem Sofa sitzt.
  // Schwerer wiegt, dass damit die Wettkampf- und die Reduktions-Aussage
  // verdraengt wurden.
  const u = bestimmeUrteil(achse({ jetzt: 20, bloecke: [geplant(19.5, 21, "Fussballtraining")] }), {
    ...LEER,
    ueberlastung: { level: "reduzieren", grund: "Deine Form fällt." },
  });
  assert.equal(u.kopf, "Deine Last ist gerade hoch", "die Sicherheitsaussage darf nicht hinter einer Planzeile verschwinden");
});

test("SKEPTIKER: ein Trainingslager ist kein Wettkampf", () => {
  // Am ersten Lagertag stand "Wettkampf heute (Prio C)" — getRaces liefert
  // Lager mit, und das Werkzeug setzt fuer sie die Prioritaet C.
  const u = bestimmeUrteil(achse(), { ...LEER, ruhetag: true, lager: { tag: 1, von: 9 } });
  assert.equal(u.kopf, "Trainingslager");
});

test("SKEPTIKER: erledigt ohne Startzeit bleibt erledigt", () => {
  // Eine per Chat erfasste Einheit hat kein startedAt, erzeugt also keinen
  // Block. Die Tatsache bleibt trotzdem wahr — vorher sagte die Seite
  // "Nichts geplant für heute".
  const u = bestimmeUrteil(achse({ bloecke: [] }), { ...LEER, erledigt: true, erledigtTitel: "Fussballtraining" });
  assert.equal(u.kopf, "Alles gemacht heute");
  assert.match(u.rest, /Fussballtraining/);
});

test("SKEPTIKER: zwei Einheiten mischen nicht Titel und Uhrzeit verschiedener Zeilen", () => {
  const u = bestimmeUrteil(achse({ bloecke: [gemacht(7, 8.5, "Longrun"), gemacht(18, 18.75, "Krafttraining")] }), {
    ...LEER,
    erledigt: true,
    erledigtTitel: "Longrun",
  });
  assert.match(u.rest, /2 Einheiten, zuletzt 18:00/);
});

test("SKEPTIKER: ohne Planzeile ist es kein Ruhetag", () => {
  // Fehlt die Zeile ganz (Saat noch nicht gelaufen, Plan ausgelaufen), hat
  // niemand Ruhe entschieden — und "Noch keine Daten" war unerreichbar.
  const u = bestimmeUrteil(achse(), { ...LEER, ruhetag: true, keinPlan: true, ohneDaten: true });
  assert.equal(u.kopf, "Noch keine Daten");
});

test("SKEPTIKER: eine Planzeile ohne Dauerangabe verschwindet nicht", () => {
  // durationMin null heisst "nicht angegeben", nicht "Ruhetag" — die Zeile
  // erzeugt keinen Block, steht aber im Plan.
  const u = bestimmeUrteil(achse({ bloecke: [] }), { ...LEER, offeneZeilen: 1 });
  assert.match(u.kopf, /steht noch etwas an/);
  assert.equal(u.fenster, null);
});

test("Wettkampf schlaegt Ueberlastung und Fenster", () => {
  const u = bestimmeUrteil(achse({ bloecke: [geplant(19, 20.5)] }), {
    ...LEER,
    wettkampf: { name: "Gippinger Stauseelauf", prio: "A" },
    ueberlastung: { level: "reduzieren", grund: "Deine Form fällt." },
  });
  assert.equal(u.kopf, "Wettkampf heute");
  assert.match(u.rest, /Gippinger Stauseelauf \(Prio A\)/);
  assert.equal(u.fenster, null);
});

test("Ueberlastung schlaegt das gruene Fenster — Sicherheit vor Angebot", () => {
  const u = bestimmeUrteil(achse({ bloecke: [geplant(19, 20.5)] }), {
    ...LEER,
    ueberlastung: { level: "reduzieren", grund: "Deine HRV liegt seit 2 Tagen unter deiner Norm (52 statt 68 ms)." },
  });
  assert.equal(u.kopf, "Deine Last ist gerade hoch");
  assert.equal(u.rest, "Deine HRV liegt seit 2 Tagen unter deiner Norm (52 statt 68 ms).", "der Grund mit der Zahl, wie in der Nachricht (R-128)");
  assert.equal(u.ton, "ink", "gruen hiesse 'du hast Platz' — das waere eine Luege in der Farbe");
  assert.equal(u.fenster, null);
});

test("hat die Lastpruefung den Plan geaendert, sagt die Schlagzeile, bis wann (R-128)", () => {
  // «Heute zurückschrauben» stand bis zum 25.12.2026 auch da, wenn am Plan nichts zurueckgenommen war.
  const lage = (ueberlastung) => bestimmeUrteil(achse({ bloecke: [geplant(19, 20.5)] }), { ...LEER, ueberlastung });
  const grund = "Deine Form fällt seit über 7 Tagen (heute -31).";
  assert.equal(lage({ level: "reduzieren", grund, wenigerBis: "Mi 30.12." }).kopf, "Weniger Umfang bis Mi 30.12.");
  assert.equal(lage({ level: "reduzieren", grund, wenigerBis: null }).kopf, "Deine Last ist gerade hoch");
  assert.equal(lage({ level: "reduzieren", nfor: true, grund, wenigerBis: "Mi 30.12." }).kopf, "Entlastungswoche nötig");
});

test("NFOR wird als solches benannt", () => {
  const u = bestimmeUrteil(achse({ bloecke: [geplant(19, 20.5)] }), {
    ...LEER,
    ueberlastung: { level: "reduzieren", nfor: true, grund: "Deine Form fällt." },
  });
  assert.equal(u.kopf, "Entlastungswoche nötig");
});

test("beobachten allein aendert die Schlagzeile NICHT", () => {
  // Ein einzelnes Flag ist im Rahmen von FOR normal (12.2) — daraus eine
  // Warnung zu machen waere Alarmismus.
  const u = bestimmeUrteil(achse({ bloecke: [geplant(19, 20.5)] }), {
    ...LEER,
    ueberlastung: { level: "beobachten", grund: null },
  });
  assert.equal(u.kopf, "Freies Fenster");
});

test("Ruhetag und trotzdem trainiert wird benannt, nicht als 'gemacht' verkauft", () => {
  const u = bestimmeUrteil(achse({ bloecke: [gemacht(7, 8)] }), {
    ...LEER,
    ruhetag: true,
    trotzdemTrainiert: true,
    erledigtTitel: "Ruhetag",
  });
  assert.equal(u.kopf, "Ruhetag, trotzdem trainiert");
  assert.equal(u.ton, "ink");
});

test("Trainingslager, Taper und Ruhetag in dieser Rangfolge", () => {
  const lager = bestimmeUrteil(achse(), { ...LEER, ruhetag: true, lager: { tag: 3, von: 9 }, taper: { rennen: "X", tageBis: 5 } });
  assert.equal(lager.kopf, "Trainingslager");
  assert.match(lager.rest, /Tag 3 von 9/);

  const taper = bestimmeUrteil(achse(), { ...LEER, ruhetag: true, taper: { rennen: "Marathon", tageBis: 5 } });
  assert.equal(taper.kopf, "Taper läuft");
  assert.match(taper.rest, /noch 5 Tage bis Marathon/);

  const morgen = bestimmeUrteil(achse(), { ...LEER, taper: { rennen: "Marathon", tageBis: 1 } });
  assert.match(morgen.rest, /morgen Marathon/);

  const ruhe = bestimmeUrteil(achse(), { ...LEER, ruhetag: true });
  assert.equal(ruhe.kopf, "Ruhetag");
});

test("ohne jede Datengrundlage keine Aussage ueber freie Zeit", () => {
  const u = bestimmeUrteil(achse({ jetzt: 10, bloecke: [] }), { ...LEER, ohneDaten: true });
  assert.equal(u.kopf, "Noch keine Daten");
  assert.equal(u.fenster, null);
});

test("DER GEMELDETE FALL (03.09.): Lauf gemacht, abends das feste Training — kein Fenster, sondern 'erledigt' und was noch kommt", () => {
  // Morgens 11:21 gelaufen, abends Fussballtraining um 19:30 (feste Zeit).
  // Vorher stand "Gruenes Fenster ab 13 Uhr" — Platz fuer etwas, das
  // laengst gemacht war.
  const u = bestimmeUrteil(
    achse({ jetzt: 12.97, bloecke: [gemacht(11.35, 12.05, "Künten - Lockere Grundlage"), geplant(19.5, 21, "Fussballtraining (fix)")] }),
    LEER,
  );
  assert.equal(u.kopf, "Künten - Lockere Grundlage erledigt");
  assert.equal(u.rest, "heute Abend noch Fussballtraining (fix), 19:30.");
  assert.equal(u.ton, "brand");
  assert.equal(u.fenster, null, "nichts mehr zu legen — kein Fenster");
});

test("REGRESSION: ist die offene Einheit ohne feste Zeit, bleibt das Fenster — auch wenn morgens schon etwas war", () => {
  const u = bestimmeUrteil(
    achse({ jetzt: 12.97, bloecke: [gemacht(7, 7.75, "Shakeout"), geplant(15, 16.5, "Krafttraining", true)] }),
    LEER,
  );
  assert.equal(u.kopf, "Freies Fenster", "das Krafttraining hat noch keinen Platz");
  assert.ok(u.fenster);
});

test("REGRESSION: ohne absolvierte Einheit bleibt das Fenster vor dem festen Training", () => {
  const u = bestimmeUrteil(achse({ jetzt: 12.97, bloecke: [geplant(19.5, 21, "Fussballtraining (fix)")] }), LEER);
  assert.equal(u.kopf, "Freies Fenster");
  assert.match(u.rest, /ab 13 Uhr/);
});

test("der Tagesabschnitt richtet sich nach der Uhrzeit des festen Termins", () => {
  const mittag = bestimmeUrteil(achse({ jetzt: 9, bloecke: [gemacht(7, 7.75, "Lauf"), geplant(12.5, 13.5, "Kraft")] }), LEER);
  assert.match(mittag.rest, /^heute Mittag noch Kraft, 12:30\.$/);
  const nachmittag = bestimmeUrteil(achse({ jetzt: 9, bloecke: [gemacht(7, 7.75, "Lauf"), geplant(15, 16, "Kraft")] }), LEER);
  assert.match(nachmittag.rest, /^heute Nachmittag noch Kraft, 15:00\.$/);
});

test("die geplante Einheit ist vorbei — dann kein Fenster-Satz mehr", () => {
  // Genau der Fall im Test am 01.09.: Fussballtraining 19:30, aufgerufen um
  // 23:07. "Kein freies Fenster vor 19:30" war formal richtig und trotzdem
  // Unsinn.
  const u = bestimmeUrteil(achse({ jetzt: 23.1, bis: 24, bloecke: [geplant(19.5, 21, "Fussballtraining (fix)")] }), LEER);
  assert.equal(u.kopf, "Fussballtraining (fix)");
  assert.match(u.rest, /war für 19:30 geplant/);
  assert.equal(u.fenster, null);
});

test("das gruene Fenster bleibt der Normalfall", () => {
  const u = bestimmeUrteil(
    achse({ jetzt: 16.7, bloecke: [belegt(9, 11.5), geplant(19.5, 21, "Fussball")] }),
    LEER,
  );
  assert.equal(u.kopf, "Freies Fenster");
  assert.match(u.rest, /ab 17 Uhr/);
  assert.ok(u.fenster && u.fenster.von === 17, "die Achse faerbt genau diese Strecke ein");
});

test("das Fenster endet am festen Termin, auch wenn die offene Einheit keine Uhrzeit hat", () => {
  // Gefunden am 20.09.2026 im Bild: die offene Einheit ohne Uhrzeit gibt kein
  // Ziel vor, also zaehlt der ganze Rest des Tages — und das gruene Band lief
  // quer ueber das Vereinstraining um 19:30. Acht Stunden freie Zeit, von
  // denen anderthalb belegt sind.
  const u = bestimmeUrteil(
    achse({
      jetzt: 13.9,
      bloecke: [geplant(13.9, 14.65, "Feldtest", true), geplant(19.5, 21, "Fussballtraining (fix)")],
    }),
    LEER,
  );
  assert.equal(u.kopf, "Freies Fenster");
  assert.ok(u.fenster, "es gibt Platz vor dem Training");
  assert.equal(u.fenster.bis, 19.5, "und der endet, wenn das Training beginnt");
});

test("ein offenes Fenster sagt bis wann, ein kuenftiges ab wann", () => {
  // Auf die halbe Stunde gerundet: bei 17:00 ist das Fenster offen …
  const offen = bestimmeUrteil(achse({ jetzt: 17, bloecke: [geplant(19.5, 21)] }), LEER);
  assert.match(offen.rest, /bis 19:30/);
  // … bei 17:12 nicht mehr, dort beginnt es erst 17:30. Auf "ab 17:12 Uhr"
  // zu runden waere technisch richtig und menschlich falsch.
  const spaeter = bestimmeUrteil(achse({ jetzt: 17.2, bloecke: [geplant(19.5, 21)] }), LEER);
  assert.match(spaeter.rest, /ab 17:30 Uhr/);
});

test("die alte Aufrufform mit einem Boolean funktioniert weiter", () => {
  // Rueckwaertskompatibel — sonst haette jeder Aufrufer gleichzeitig
  // umgestellt werden muessen.
  const u = bestimmeUrteil(achse(), true);
  assert.equal(u.kopf, "Ruhetag");
});

test("der Grund wird auf einen Satz gekuerzt, nicht auf einen Absatz", () => {
  const u = bestimmeUrteil(achse({ bloecke: [geplant(19, 20.5)] }), {
    ...LEER,
    ueberlastung: {
      level: "reduzieren",
      grund:
        "Heute nur locker in Zone 1. Danach zwei Tage beobachten und die HRV am Morgen erneut messen, bevor du die naechste harte Einheit ansetzt.",
    },
  });
  assert.equal(u.rest, "Heute nur locker in Zone 1.");
});

// ── Nachtraege aus der Pruefung vom 02.09. ────────────────────────────────
import { stundeAusUhrzeit } from "../lib/tagesachse.ts";

test("ganztaegig belegt (eigene Zeitangabe): kein Fenster, sondern 'Heute belegt'", () => {
  const a = achse({
    jetzt: 10,
    bloecke: [{ art: "geplant", von: 18, bis: 19, titel: "Krafttraining", unscharf: false }],
  });
  const u = bestimmeUrteil(a, { ruhetag: false, erledigt: false, ganztagsBelegt: "Weg", offeneZeilen: 1 });
  assert.equal(u.kopf, "Heute belegt");
  assert.match(u.rest, /Weg, ganztägig/);
  assert.equal(u.fenster, null);
  assert.equal(u.ton, "ink");
});

test("stundeAusUhrzeit laesst 24:00 als Ende zu, sonst nichts ueber 23:59", () => {
  assert.equal(stundeAusUhrzeit("24:00"), 24);
  assert.equal(stundeAusUhrzeit("24:01"), null);
  assert.equal(stundeAusUhrzeit("23:59"), 23 + 59 / 60);
});
