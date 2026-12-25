// Validator 30 im Chat: fehlt der Woche nach einer Aenderung ein Reiz? (lib/reizLuecke.ts). Der Weg
// durch das Werkzeug steht in reizNetz.test.mjs. Alle Daten erfunden, ohne Datenbank.
import { test } from "node:test";
import assert from "node:assert/strict";
import { wochenBilanzenFuer } from "../lib/planSanity.ts";
import { nochOffen, reizHinweis, reizLuecken, reizSperre } from "../lib/reizLuecke.ts";
import { normalisiereSkelett } from "../lib/skeleton.ts";

// Mo 05.10. bis So 11.10.2026, danach die naechste Woche.
const TAGE = ["2026-10-05", "2026-10-06", "2026-10-07", "2026-10-08", "2026-10-09", "2026-10-10", "2026-10-11"];
const [MO, DI, MI, DO, FR, SA, SO] = TAGE;
const NAECHSTE = ["2026-10-12", "2026-10-13", "2026-10-14", "2026-10-15", "2026-10-16", "2026-10-17", "2026-10-18"];
const z = (date, sessionTyp, title, mehr = {}) => ({ date, slot: "ganztags", title, detail: "Text", sessionTyp, durationMin: 50, arbeitMin: null, startTime: null, ...mehr });
const hit = (date, mehr = {}) => z(date, "hit", "VO2max-Intervalle", { arbeitMin: 16, ...mehr });
const schwelle = (date, mehr = {}) => z(date, "schwelle", "Schwellenlauf", { arbeitMin: 24, ...mehr });
const locker = (date, mehr = {}) => z(date, "z1z2", "Lockerer Dauerlauf", mehr);
const lang = (date, mehr = {}) => z(date, "z1z2", "Langer Lauf", { durationMin: 100, ...mehr });
const ctx = ({ min = 1, ausnahmen = [], skelett = null, ...wochen } = {}) => ({
  wochen: { heute: MO, soll: () => ({ kraft: null, qualitaet: { min, max: 3 }, ausnahmen }), vergangenesGeliefert: true, ...wochen },
  abstand: { mindestTage: 2 },
  skelett: skelett ? normalisiereSkelett({ eintraege: [], ...skelett }) : null,
});
/** Eine lockere Woche mit dem langen Lauf am Sonntag; `anders` ersetzt Tage. */
const woche = (anders = {}, tage = TAGE) => tage.map((d, i) => anders[d] ?? (i === 6 ? lang(d) : locker(d)));
const luecken = (vorher, nachher, beruehrt, c = ctx()) =>
  reizLuecken({ vorher: wochenBilanzenFuer(vorher, c), nachher: wochenBilanzenFuer(nachher, c), zeilenVorher: vorher, zeilenNachher: nachher, beruehrt: new Set(beruehrt), heute: c.wochen.heute, ctx: c });
const VORHER = woche({ [DI]: hit(DI) });

test("Faellt die einzige harte Einheit weg, steht da, welche es war und wo sie noch Platz haette", () => {
  const [l, ...rest] = luecken(VORHER, woche(), [DI]);
  assert.equal(rest.length, 0);
  assert.deepEqual([l.montag, l.ist, l.min, l.weg], [MO, 0, 1, [{ date: DI, title: "VO2max-Intervalle" }]]);
  // Der Tag der Aenderung und der Tag des langen Laufs stehen nicht zur Wahl, heute auch nicht.
  assert.deepEqual(l.platz, [MI, DO, FR, SA]);
  // Zu klein gemacht zaehlt gleich: die Woche hat danach keinen Reiz.
  assert.equal(luecken(VORHER, woche({ [DI]: hit(DI, { arbeitMin: 6 }) }), [DI]).length, 1);
  // In die naechste Woche geschoben auch.
  const zwei = (a, b) => [...woche(a), ...woche(b, NAECHSTE)];
  assert.deepEqual(luecken(zwei({ [DI]: hit(DI) }), zwei({}, { [NAECHSTE[1]]: hit(NAECHSTE[1]) }), [DI, NAECHSTE[1]]).map((x) => x.montag), [MO]);
  // Heissen zwei gleich, fehlt die von dem Tag, an dem sie nicht mehr steht.
  const gleich = luecken(woche({ [DI]: schwelle(DI), [FR]: schwelle(FR) }), woche({ [FR]: schwelle(FR) }), [DI], ctx({ min: 2 }));
  assert.deepEqual(gleich.map((x) => x.weg), [[{ date: DI, title: "Schwellenlauf" }]]);
});

test("Keine Luecke: verschoben, ersetzt, ueber der Mindestzahl oder schon vorher zu wenig", () => {
  assert.deepEqual(luecken(VORHER, woche({ [DO]: hit(DO) }), [DI, DO]), [], "in derselben Woche verschoben");
  assert.deepEqual(luecken(VORHER, woche({ [DI]: schwelle(DI) }), [DI]), [], "eine andere harte Einheit an ihrer Stelle");
  const zwei = woche({ [DI]: hit(DI), [FR]: schwelle(FR) });
  assert.deepEqual(luecken(zwei, VORHER, [FR]), [], "eine von zweien, wenn eine genuegt");
  assert.equal(luecken(zwei, VORHER, [FR], ctx({ min: 2 })).length, 1, "sind zwei abgemacht, fehlt sie");
  assert.deepEqual(luecken(VORHER, woche({ [DI]: hit(DI), [MI]: locker(MI, { durationMin: 30 }) }), [MI], ctx({ min: 2 })), [], "die Aenderung nimmt keinen Reiz weg");
  assert.deepEqual(luecken(woche({ [DI]: hit(DI, { outcome: "ausgefallen" }) }), woche(), [DI], ctx({ heute: DI })), [], "heute ausgefallen: weg war sie schon vorher");
});

test("Keine Luecke, wo die Mindestzahl nicht gilt: Ausnahme, Rennwoche, Woche noch nicht ausgeplant", () => {
  const entlastung = [{ art: "deload", von: MO, bis: SO, grund: "Entlastungswoche", gilt: ["kraft", "qualitaet"] }];
  assert.deepEqual(luecken(VORHER, woche(), [DI], ctx({ ausnahmen: entlastung })), []);
  // Das Rennen steht bei den Wettkaempfen, selten als Zeile im Plan: beides zaehlt.
  assert.deepEqual(luecken(VORHER, woche(), [DI], ctx({ renntage: new Set([SA]) })), []);
  assert.deepEqual(luecken(VORHER, woche({ [SA]: z(SA, "wettkampf", "Stadtlauf") }), [DI]), []);
  assert.equal(luecken(VORHER, woche(), [DI], ctx({ renntage: new Set([NAECHSTE[5]]) })).length, 1, "ein Rennen in der naechsten Woche ersetzt diesen Reiz nicht");
  const offen = (zeilen) => zeilen.filter((x) => x.date !== SA);
  assert.deepEqual(luecken(offen(VORHER), offen(woche()), [DI]), []);
});

test("Sperre: sie nennt den Tag mit Abstand, ihren eigenen Tag und den Weg fuer seinen Wunsch", () => {
  const sperre = (vorher, nachher, tage, c = ctx()) => reizSperre(luecken(vorher, nachher, tage, c), vorher, c.wochen.heute, c);
  const text = sperre(VORHER, woche(), [DI]);
  assert.match(text, /^NICHT geaendert: damit fiele «VO2max-Intervalle» \(Di 06\.10\.\) weg, und die Woche ab Mo 05\.10\. haette 0 von mindestens 1 harten Einheiten\. /);
  assert.match(text, /leg sie auf Mi 07\.10\. \(swap\), dort haelt sie den Abstand, oder lass sie stehen\. /);
  assert.match(text, /nicht unter die Mindestdosis \(arbeitMin: Schwelle 15, darueber 12\)/);
  assert.match(text, /Will ER sie weglassen, ruf das Werkzeug noch einmal mit vereinbart: true auf\. Ist er krank oder schmerzt etwas/);
  assert.equal(sperre(VORHER, VORHER, []), null);

  // Heute nicht «lass sie stehen»: er hat vielleicht einen Grund, der Tausch bleibt.
  const heute = sperre(VORHER, woche(), [DI], ctx({ heute: DI }));
  assert.match(heute, /solange sie Platz hat: leg sie auf Mi 07\.10\. \(swap\), dort haelt sie den Abstand\. Kleiner/);
  // Ist alles andere abgemacht, bleibt nur ihr eigener Tag.
  const fest = Object.fromEntries([MI, DO, FR, SA].map((d) => [d, locker(d, { pinned: true })]));
  assert.match(sperre(woche({ ...fest, [DI]: hit(DI) }), woche(fest), [DI]), /solange sie Platz hat: lass sie stehen\. Kleiner/);
  // Und steht sie dort falsch, hat sie keinen Platz: dann darf der Coach.
  const nah = { ...fest, [DI]: hit(DI, { pinned: true }), [MI]: schwelle(MI) };
  assert.equal(sperre(woche(nah), woche({ ...nah, [MI]: locker(MI) }), [MI], ctx({ min: 2 })), null);
  // Ein Fahrtag wechselt nie den Tag, stehen bleiben kann er immer.
  const moto = woche({ [DI]: z(DI, "hit", "Motocross Moto-Serie", { arbeitMin: 40 }) });
  assert.match(sperre(moto, woche(), [DI]), /«Motocross Moto-Serie» .*solange sie Platz hat: lass sie stehen\. Kleiner/);
});

test("Hinweis nach seiner Aenderung: hoechstens zwei freie Tage, sonst verfaellt der Reiz", () => {
  const l = luecken(VORHER, woche(), [DI]);
  const frei = reizHinweis(l);
  assert.match(frei, /^HINWEIS, der Woche ab Mo 05\.10\. fehlt jetzt eine harte Einheit: «VO2max-Intervalle» \(Di 06\.10\.\)\. Platz mit Abstand haette eine harte Einheit am Mi 07\.10\. oder Do 08\.10\.\. Biete ihm das einmal an/);
  assert.match(reizHinweis([{ ...l[0], platz: [] }]), /Kein anderer Tag dieser Woche haelt den Abstand, der Reiz verfaellt\. .* hol ihn nicht in der naechsten Woche nach\.$/);
  assert.equal(reizHinweis([]), "");
});

test("Nach dem Schreiben zaehlt, was wirklich dasteht", () => {
  const l = luecken(VORHER, woche(), [DI]);
  assert.equal(nochOffen(l, wochenBilanzenFuer(woche(), ctx())).length, 1);
  assert.equal(nochOffen(l, wochenBilanzenFuer(VORHER, ctx())).length, 0, "die Aenderung ist nicht durchgekommen");
  assert.equal(nochOffen(l, []).length, 0);
  // Schon vorher eine zu wenig: kam die Aenderung nicht durch, fehlt durch sie nichts.
  const zwei = ctx({ min: 2 });
  const knapp = luecken(VORHER, woche(), [DI], zwei);
  assert.deepEqual(knapp.map((x) => [x.ist, x.min]), [[0, 2]]);
  assert.equal(nochOffen(knapp, wochenBilanzenFuer(VORHER, zwei)).length, 0);
  assert.equal(nochOffen(knapp, wochenBilanzenFuer(woche(), zwei)).length, 1);
});
