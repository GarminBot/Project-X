// Der Weg zurueck nach einer Verletzung (R-162, R-07; Fynn, 31.12.2026): lib/beschwerdeRueckkehr.ts
// (rueckwegNach), lib/wochenumfang.ts (stufeNachVerletzung), lib/lastJeSportart.ts, lib/planPruefKontext.ts.
//
// Der Anlass: nach sechs verletzten Wochen bestand der Schnitt nur noch aus verletzten Wochen, und der Plan
// haette erst nach vier Monaten wieder so viel erlaubt wie davor. Das Laufen dagegen hatte gar keine
// Wochengrenze, solange der Wiederaufbau lief. Alle Personen und Zahlen hier sind erfunden.
import assert from "node:assert/strict";
import { test } from "node:test";
import "./hook.mjs";

const { rueckwegNach } = await import("../lib/beschwerdeRueckkehr.ts");
const { aufzeichnungsTage, entlastungBezug, grenzeFuer, grundlageDerGrenze, stufeNachVerletzung, umfangAuftrag, umfangsVerstoesse, vergangeneMinutenJeTag, wochenSchnitt } = await import("../lib/wochenumfang.ts");
const { grenzeInWorten, lastJeSportart, lastJeSportartAuftrag, sportGrenzeFuer, sportHerkunft, sportLastVerstoesse } = await import("../lib/lastJeSportart.ts");
const { grundlageText, grundlageZahlen, offeneWoche } = await import("../lib/wochenStand.ts");
const { baueWochenKontext } = await import("../lib/planPruefKontext.ts");
const { umfangKontextAus } = await import("../lib/planSanity.ts");
const { shiftIsoDate } = await import("../lib/time.ts");

// Montag, 5. Oktober 2026.
const MONTAG = "2026-10-05";
const vor = (wochen, tag = 0) => shiftIsoDate(MONTAG, -7 * wochen + tag);
const nach = (wochen) => vor(-wochen);
const beschwerde = (o) => ({ id: o.id ?? `b${o.seit}`, art: "schmerz", ort: "Knie", stufe: "locker", stufeSeit: o.seit, sportarten: ["lauf"], verlauf: [], laengsteVorherMin: null, ...o });
/** Je Woche ab `ab` so viele Minuten, an einem Tag. */
const proTag = (ab, ...minuten) => new Map(minuten.map((m, i) => [shiftIsoDate(ab, 7 * i + 1), m]));

// ── DIE TAGE ────────────────────────────────────────────────────────────────

test("Der Weg beginnt mit dem Abschluss, und «davor» ist der Tag, an dem es begann", () => {
  const b = beschwerde({ seit: "2026-08-10", stufeSeit: "2026-09-01", ende: "2026-09-15", verlauf: [{ am: "2026-08-20", stufe: "pause" }, { am: "2026-09-01", stufe: "locker" }] });
  // Gemeldet hat er es zehn Tage spaeter: beide Tage zaehlen, der Aufrufer nimmt den hoeheren Schnitt.
  assert.deepEqual(rueckwegNach([b]), { ab: "2026-09-15", davor: ["2026-08-10", "2026-08-20"] });
  // «Seit drei Jahren» sagt nichts ueber den Umfang vor dieser Pause.
  assert.deepEqual(rueckwegNach([{ ...b, seit: "2023-08-10" }]).davor, ["2026-08-20"]);
  // Solange noch etwas offen ist, kommt der ganze Umfang nicht zurueck.
  assert.equal(rueckwegNach([{ ...b, ende: undefined }]), null);
  assert.equal(rueckwegNach([b, beschwerde({ id: "z", ort: "Schulter", sportarten: ["schwimmen"], seit: "2026-09-10", stufe: "pause" })]), null);
  assert.equal(rueckwegNach([]), null);
  // Nur beobachtet, oder ein Warnzeichen: da fiel nichts aus, was zurueckkommen muesste.
  assert.equal(rueckwegNach([beschwerde({ seit: "2026-08-10", stufe: "beobachten", ende: "2026-08-20" })]), null);
  assert.equal(rueckwegNach([{ ...b, art: "warnzeichen" }]), null);
});

test("Eine Sportart kommt zurueck, sobald sie wieder erlaubt ist, auch wenn die Beschwerde noch offen ist", () => {
  const offen = beschwerde({ seit: "2026-08-20", stufeSeit: "2026-09-01", verlauf: [{ am: "2026-08-20", stufe: "pause" }, { am: "2026-09-01", stufe: "locker" }] });
  assert.deepEqual(rueckwegNach([offen], "lauf"), { ab: "2026-09-01", davor: ["2026-08-20"] });
  assert.equal(rueckwegNach([offen], "fussball"), null, "eine andere Sportart betrifft es nicht");
  assert.equal(rueckwegNach([{ ...offen, stufe: "pause", stufeSeit: "2026-08-20" }], "lauf"), null, "in der Pause ist sie gesperrt");
  // Eine zweite Stelle sperrt sie weiter.
  assert.equal(rueckwegNach([offen, beschwerde({ id: "z", ort: "Schienbein", seit: "2026-09-05", stufe: "pause" })], "lauf"), null);
});

test("Kommt innert acht Wochen die naechste Verletzung, zaehlt auch die Zeit vor der ersten", () => {
  const mitPause = (o) => beschwerde({ ...o, verlauf: [{ am: o.seit, stufe: "pause" }, { am: o.stufeSeit, stufe: "locker" }] });
  const erste = mitPause({ id: "a", ort: "Wade", seit: "2026-07-01", stufeSeit: "2026-07-10", ende: "2026-07-20" });
  const zweite = mitPause({ id: "b", ort: "Ferse", seit: "2026-08-20", stufeSeit: "2026-08-30", ende: "2026-09-10" });
  assert.deepEqual(rueckwegNach([zweite, erste]), { ab: "2026-09-10", davor: ["2026-07-01", "2026-08-20"] });
  // Dazwischen lagen mehr als acht Wochen: da war er laengst zurueck.
  assert.deepEqual(rueckwegNach([mitPause({ ...erste, seit: "2026-06-19", stufeSeit: "2026-06-21", ende: "2026-06-24" }), zweite]).davor, ["2026-08-20"]);
  // Begann es frueher als zwoelf Wochen vor dem Weg, sagt die Zeit davor nichts mehr (dann hilft das Fundament).
  assert.deepEqual(rueckwegNach([mitPause({ seit: "2026-05-01", stufeSeit: "2026-08-20", ende: "2026-09-10" })]).davor, []);
});

// ── DIE STUFEN ──────────────────────────────────────────────────────────────

test("Die Stufen: 60 % von davor, nach jeder geschafften Woche zehn Prozent mehr, nie darueber hinaus", () => {
  const weg = { abMontag: MONTAG, vorher: 400 };
  const k = { heute: MONTAG, vergangenProTag: new Map() };
  const grenzen = Array.from({ length: 13 }, (_, i) => stufeNachVerletzung(nach(i), weg, k)?.grenze ?? null);
  assert.deepEqual(grenzen, [240, 264, 290, 319, 351, 386, 400, 400, 400, 400, 400, 400, null], "nach zwoelf Wochen sagt der Schnitt wieder genug");
  assert.equal(stufeNachVerletzung(vor(1), weg, k), null, "davor gibt es keine Stufe");
  assert.equal(stufeNachVerletzung(MONTAG, null, k), null);
  assert.equal(stufeNachVerletzung(MONTAG, { ...weg, vorher: 0 }, k), null);
  // Wer wenig machte, steigt wie sonst auch in Schritten von 30 Minuten.
  assert.deepEqual([0, 1, 2, 3].map((i) => stufeNachVerletzung(nach(i), { ...weg, vorher: 200 }, k).grenze), [120, 150, 180, 200]);
  // Erst nach einer ganzen Woche mit dem alten Umfang ist er zurueck, nicht schon, wenn sie ansteht.
  assert.deepEqual([6, 7].map((i) => stufeNachVerletzung(nach(i), weg, k).zurueck), [false, true]);
});

test("Eine Woche, die er nicht geschafft hat, hebt die Stufe nicht, und mehr als die Stufe beschleunigt nicht", () => {
  const weg = { abMontag: vor(3), vorher: 400 };
  const stufe = (...minuten) => stufeNachVerletzung(MONTAG, weg, { heute: MONTAG, vergangenProTag: proTag(vor(3), ...minuten) }).grenze;
  assert.equal(stufe(240, 264, 290), 319);
  assert.equal(stufe(0, 0, 0), 240, "drei Wochen ohne Training: er beginnt dort, wo er stand");
  assert.equal(stufe(240, 100, 264), 290, "die schwache Woche dazwischen wird wiederholt");
  assert.equal(stufe(204, 0, 0), 264, "85 % der Stufe genuegen");
  assert.equal(stufe(203, 0, 0), 240);
  assert.equal(stufe(400, 400, 400), 319, "eine zu grosse Woche ist kein Beweis, dass er mehr vertraegt");
  // Die laufende Woche gilt als geschafft, wie geplant. Am Sonntag ist sie gelaufen: dann zaehlt, was war.
  const jetzt = { abMontag: MONTAG, vorher: 400 };
  const naechste = (heute, minuten) => stufeNachVerletzung(nach(1), jetzt, { heute, vergangenProTag: proTag(MONTAG, minuten) }).grenze;
  assert.deepEqual([naechste(shiftIsoDate(MONTAG, 2), 60), naechste(shiftIsoDate(MONTAG, 6), 60), naechste(shiftIsoDate(MONTAG, 6), 250)], [264, 240, 264]);
});

test("Nach einer Entlastungswoche bleibt die Stufe stehen", () => {
  const weg = { abMontag: MONTAG, vorher: 400, entlastungAm: (m) => m === nach(2) };
  const k = { heute: MONTAG, vergangenProTag: new Map() };
  assert.deepEqual([0, 1, 2, 3, 4].map((i) => stufeNachVerletzung(nach(i), weg, k).grenze), [240, 264, 290, 290, 319]);
  assert.deepEqual([0, 1, 2, 3, 4].map((i) => stufeNachVerletzung(nach(i), weg, k).zuletzt), [240, 240, 264, 264, 290]);
});

// ── DER GANZE UMFANG ────────────────────────────────────────────────────────

/** Die Wochen vor MONTAG (die neuste zuletzt), je Woche zwei Radeinheiten. */
const kontext = (minuten, mehr = {}) => {
  const einheiten = minuten.flatMap((m, i) => (m ? [1, 4].map((tag) => ({ date: vor(minuten.length - i, tag), type: "Ride", title: "Rad", durationMin: m / 2 })) : []));
  const alle = vergangeneMinutenJeTag(einheiten, [], MONTAG);
  return { heute: MONTAG, schnitt: wochenSchnitt(alle, MONTAG, { aufgezeichnet: aufzeichnungsTage(einheiten) }), vergangenProTag: alle, jeSportart: null, ...mehr };
};
const VERLETZT = [150, 150, 150, 150, 150, 150];
const WEG = { abMontag: MONTAG, vorher: 400 };
const grenzen = (k, n = 3) => Array.from({ length: n }, (_, i) => { const g = grenzeFuer(nach(i), k); return g && [g.grenze, g.grund]; });

test("Nach langer Verletzung misst sich die Woche an der Zeit davor, nicht am Schnitt der verletzten Wochen", () => {
  assert.deepEqual(grenzen(kontext(VERLETZT)), [[180, "rampe"], [210, "rampe"], [240, "rampe"]]);
  assert.deepEqual(grenzen(kontext(VERLETZT, { nachVerletzung: WEG })), [[240, "verletzung"], [264, "verletzung"], [290, "verletzung"]]);
  // Ohne einen Schnitt von jetzt ebenso: sonst gaebe es gar keine Grenze.
  assert.deepEqual(grenzen({ ...kontext([]), nachVerletzung: WEG }), [[240, "verletzung"], [264, "verletzung"], [290, "verletzung"]]);
});

test("Der Weg hebt die Grenze nur an: nach einer kurzen Verletzung traegt der Schnitt noch", () => {
  const kurz = [400, 400, 400, 400, 390, 380];
  assert.deepEqual(grenzen(kontext(kurz, { nachVerletzung: WEG })), grenzen(kontext(kurz)));
  for (const wochen of [VERLETZT, kurz, [400, 380, 90, 60, 200, 210], [300, 0, 0, 0, 100, 120]])
    for (let i = 0; i < 12; i++) {
      const ohne = grenzeFuer(nach(i), kontext(wochen))?.grenze ?? 0;
      assert.ok(grenzeFuer(nach(i), kontext(wochen, { nachVerletzung: WEG })).grenze >= ohne, `Woche ${i} ist strenger als ohne den Weg`);
    }
});

test("Ueber das Wochenziel hinaus geht auch der Weg zurueck nicht", () => {
  assert.deepEqual(grenzen(kontext(VERLETZT, { nachVerletzung: WEG, wochenzielMin: 250 })), [[240, "verletzung"], [250, "verletzung"], [250, "verletzung"]]);
});

test("Eine Pause in der Verletzung bremst weiter, aber nie unter den Weg zurueck; eine spaetere bremst wie immer", () => {
  // Drei Wochen ohne Training wegen der Verletzung: der Schnitt zaehlt noch die gesunden Wochen, und ohne die
  // Bremse duerfte er sofort wieder alles.
  const pause = { abMontag: MONTAG, vorher: 400, verletzt: true };
  const gesund = kontext([400, 400, 400, 400, 390, 380]);
  assert.deepEqual(grenzen({ ...gesund, nachVerletzung: WEG, wiedereinstieg: pause }), [[240, "wiedereinstieg"], [264, "wiedereinstieg"], [290, "wiedereinstieg"]]);
  // Vor der Pause fuhr er schon weniger: 60 % davon waeren 90 Minuten.
  assert.deepEqual(grenzen(kontext(VERLETZT, { nachVerletzung: WEG, wiedereinstieg: { ...pause, vorher: 150 } })), [[240, "verletzung"], [264, "verletzung"], [290, "verletzung"]]);
  // Die Ferien danach haben mit der Verletzung nichts zu tun.
  assert.deepEqual(grenzen(kontext(VERLETZT, { nachVerletzung: WEG, wiedereinstieg: { abMontag: MONTAG, vorher: 150 } }), 1), [[90, "wiedereinstieg"]]);
});

test("Krankheit, Vorgabe und sein Ja gehen dem Weg vor", () => {
  const rueckkehr = [{ von: vor(1), ab: MONTAG, stufe2: nach(1), ende: nach(2), anteile: [0.6, 0.9], davor: 0 }];
  assert.equal(grenzeFuer(MONTAG, kontext(VERLETZT, { nachVerletzung: WEG, rueckkehr })).grund, "krankheit");
  assert.deepEqual(grenzeFuer(MONTAG, kontext(VERLETZT, { nachVerletzung: WEG, vorgabeMin: () => 300 })), { grenze: 300, schnitt: 150, grund: "vorgabe", ohneVorgabe: 240 });
  assert.deepEqual(grenzeFuer(MONTAG, kontext(VERLETZT, { nachVerletzung: WEG, bestaetigt: () => 320 })), { grenze: 320, schnitt: 150, grund: "bestaetigt", ohneVorgabe: 240, gerechnetAus: "verletzung" });
  assert.equal(grenzeFuer(MONTAG, kontext(VERLETZT, { nachVerletzung: WEG, bestaetigt: () => 200 })).grund, "verletzung", "was ohnehin erlaubt ist, braucht kein Ja");
});

test("Eine Entlastungswoche auf dem Weg misst sich an dem, was er schon wieder traegt", () => {
  const entlastungAm = (m) => m === nach(2);
  const k = kontext(VERLETZT, { nachVerletzung: { ...WEG, entlastungAm }, entlastungAm });
  assert.deepEqual(entlastungBezug(nach(2), k), { minuten: 264, nachVerletzung: true });
  assert.deepEqual(entlastungBezug(nach(2), kontext(VERLETZT)), { minuten: 150, nachVerletzung: false });
  assert.equal(entlastungBezug(nach(2), kontext([])), null);
  const woche = (min) => Array.from({ length: 7 }, (_, i) => ({ date: shiftIsoDate(nach(2), i), title: i === 1 ? "Lockere Ausfahrt" : "Ruhetag", detail: "", sessionTyp: i === 1 ? "z1z2" : "ruhe", durationMin: i === 1 ? min : 0 }));
  assert.deepEqual(umfangsVerstoesse(woche(198), k), [], "75 % von 264");
  const [v] = umfangsVerstoesse(woche(230), k);
  assert.deepEqual([v.grenze, v.hart], [198, true]);
  assert.match(v.text, /unter dem, was er nach der Verletzung zuletzt wieder trug \(264 Min\), also bei 172–185 Min/);
});

test("Der Auftrag an die Planung sagt, woran sich der Umfang misst", () => {
  const t = umfangAuftrag(kontext(VERLETZT, { nachVerletzung: WEG }), MONTAG, shiftIsoDate(MONTAG, 13));
  assert.match(t, /Nach der Verletzung misst sich der Umfang nicht am Schnitt, sondern an der Zeit davor: 400 Min je Woche\. Der Weg zurueck beginnt bei rund 60 % davon, dann nach jeder Woche, die er schafft, \+10 %, bis er wieder dort ist\./);
  assert.match(t, /Woche ab 05\.10\.: hoechstens 240 Min \(Weg zurueck nach der Verletzung\)/);
  // Begann die Pause in der Verletzung, stehen nicht zwei verschiedene «davor» nebeneinander.
  assert.doesNotMatch(umfangAuftrag(kontext(VERLETZT, { nachVerletzung: WEG, wiedereinstieg: { abMontag: MONTAG, vorher: 150, verletzt: true } }), MONTAG, shiftIsoDate(MONTAG, 13)), /vor der Pause/);
  assert.match(umfangAuftrag(kontext(VERLETZT, { nachVerletzung: WEG, wiedereinstieg: { abMontag: MONTAG, vorher: 150 } }), MONTAG, shiftIsoDate(MONTAG, 13)), /60 % der 150 Min vor der Pause/);
  assert.doesNotMatch(umfangAuftrag(kontext(VERLETZT), MONTAG, shiftIsoDate(MONTAG, 13)), /Verletzung/);
});

// ── DIE EINZELNE SPORTART ───────────────────────────────────────────────────

const lauf = (date, durationMin) => ({ date, type: "Run", title: "Lauf", durationMin });
const laufWochen = (...min) => min.flatMap((m, i) => (m ? [lauf(vor(min.length - i, 1), m / 2), lauf(vor(min.length - i, 4), m / 2)] : []));
/** Rad jede Woche, damit die Wochen ohne Lauf zaehlen. */
const mitRad = (...min) => [...laufWochen(...min), ...min.map((_, i) => ({ date: vor(min.length - i, 2), type: "Ride", title: "Rad", durationMin: 120 }))];
const last = (einheiten, weg) => lastJeSportart({ einheiten, vergangen: [], heute: MONTAG, hauptsport: "laufsport", nachVerletzung: (familie) => (familie === "lauf" ? weg : null) });
const laufGrenzen = (l, n = 3) => { const s = l.sportarten.find((x) => x.familie === "lauf"); return Array.from({ length: n }, (_, i) => { const g = sportGrenzeFuer(nach(i), s, MONTAG); return g && [g.grenze, g.grund]; }); };

test("Laufen hat auf dem Weg zurueck seine eigene Grenze, auch wenn der Schnitt noch die gesunden Wochen zaehlt", () => {
  const gesund = mitRad(280, 300, 290, 300);
  assert.deepEqual(laufGrenzen(last(gesund, null)), [[322, "schnitt"], [355, "schnitt"], [390, "schnitt"]]);
  assert.deepEqual(laufGrenzen(last(gesund, { abMontag: MONTAG, vorher: 300 })), [[180, "verletzung"], [198, "verletzung"], [218, "verletzung"]]);
  // Unter 150 Minuten sind 15 Minuten je Woche mehr als zehn Prozent.
  assert.deepEqual(laufGrenzen(last(gesund, { abMontag: MONTAG, vorher: 200 })), [[120, "verletzung"], [135, "verletzung"], [150, "verletzung"]]);
});

test("Schafft er die Stufe nicht, bleibt sie stehen; wieder zurueck gilt die gewoehnliche Regel", () => {
  const schwach = last(mitRad(280, 300, 0, 0, 40, 60), { abMontag: vor(2), vorher: 300 });
  assert.deepEqual(laufGrenzen(schwach, 2), [[180, "verletzung"], [198, "verletzung"]]);
  // Sieben Wochen, jede geschafft: er macht wieder so viel wie davor, und jetzt entscheidet der Schnitt.
  assert.deepEqual(laufGrenzen(last(mitRad(0, 180, 200, 220, 240, 265, 290, 300), { abMontag: vor(7), vorher: 300 }), 1), [[301, "schnitt"]]);
  // Knapp geschafft: der Schnitt liegt noch tiefer, aber was er vorher machte, bleibt ihm.
  assert.deepEqual(laufGrenzen(last(mitRad(0, 156, 170, 186, 206, 226, 250, 256), { abMontag: vor(7), vorher: 300 }), 1), [[300, "verletzung"]]);
  assert.equal(laufGrenzen(last(mitRad(300, 300, 300, 300), { abMontag: vor(12), vorher: 300 }), 1)[0][1], "schnitt");
});

test("Wer vorher kaum lief, braucht keinen Weg zurueck, und unter 90 Minuten faellt keine Stufe", () => {
  assert.equal(laufGrenzen(last(mitRad(80, 90, 85, 90), { abMontag: MONTAG, vorher: 90 }), 1)[0][1], "schnitt");
  assert.deepEqual(laufGrenzen(last(mitRad(120, 120, 120, 120), { abMontag: MONTAG, vorher: 120 }), 1), [[90, "verletzung"]]);
});

test("Der Auftrag und die Meldung nennen die Zeit vor der Verletzung, auch wenn er zuletzt gar nicht lief", () => {
  const l = last(mitRad(0, 0, 0, 0), { abMontag: MONTAG, vorher: 300 });
  const t = lastJeSportartAuftrag(l, MONTAG, MONTAG, shiftIsoDate(MONTAG, 6));
  assert.match(t, /Laufen \(vor der Verletzung 300 Min je Woche, seither im Schnitt 0: in Schritten zurueck\): Woche ab 05\.10\. hoechstens 180 Min/);
  assert.equal(lastJeSportartAuftrag(last(mitRad(0, 0, 0, 0), null), MONTAG, MONTAG, shiftIsoDate(MONTAG, 6)), "", "wer sonst nicht laeuft, bekommt keine Zeile");
  const woche = Array.from({ length: 7 }, (_, i) => ({ date: shiftIsoDate(MONTAG, i), title: i % 2 ? "Lockerer Lauf" : "Ruhetag", detail: "", sessionTyp: i % 2 ? "z1z2" : "ruhe", durationMin: i % 2 ? 70 : 0 }));
  const [v] = sportLastVerstoesse(woche, l, MONTAG);
  assert.deepEqual([v.geplant, v.grenze, v.grund, v.vorher], [210, 180, "verletzung", 300]);
  assert.equal(
    grenzeInWorten(v, MONTAG),
    "Diese Woche wären es 210 Minuten Laufen. Nach deiner Verletzung kommt das in Schritten zurück, bis du wieder bei den 300 Minuten von davor bist. Darum sind die lockeren Einheiten kürzer.",
  );
  assert.match(sportHerkunft({ grenze: 180, schnitt: 0, grund: "verletzung", vorher: 300 }, "lauf"), /^vor der Verletzung waren es 300 Min Laufen je Woche; danach beginnt er bei rund 60 % davon, und nach jeder Woche, die er schafft, kommen 10 % oder 15 Min dazu$/);
});

// ── AUS DEM PROFIL ──────────────────────────────────────────────────────────

let nr = 0;
const einheit = (date, durationMin, type = "running") => ({ id: `e${++nr}`, source: "Garmin", date, title: type === "running" ? "Lauf" : "Rad", type, distanceKm: 10, durationMin, avgHr: 140, avgPaceMinPerKm: 5.5, startedAt: `${date} 07:00:00` });
/** Acht gesunde Wochen (240 Min Lauf, 120 Min Rad), danach verletzt nur noch Rad. */
const VERLAUF = Array.from({ length: 13 }, (_, i) => i).flatMap((i) => [...(i < 8 ? [einheit(vor(13 - i, 1), 120), einheit(vor(13 - i, 4), 120)] : []), einheit(vor(13 - i, 2), 120, "cycling")]);
const VERLETZUNG = beschwerde({ seit: vor(5), stufeSeit: vor(1, 2), ende: vor(0, -1), verlauf: [{ am: vor(5), stufe: "pause" }, { am: vor(1, 2), stufe: "locker" }] });
const baue = (beschwerden, profil = {}, mehr = {}) =>
  umfangKontextAus(
    baueWochenKontext({
      profile: { sport: "laufsport", level: "amateur", memberSince: new Date("2026-01-05T00:00:00Z"), birthYear: 1995, weeklyGoalHours: 8, trainingSkeleton: null, beschwerden, ...profil },
      races: [],
      heute: MONTAG,
      aktivitaeten: VERLAUF,
      krank: false,
      terminTage: [],
      rennserien: [],
      vergangen: [],
      ...mehr,
    }).kontext,
  );

test("Aus dem Profil: der ganze Umfang ab der ersten Woche ohne Beschwerde, das Laufen ab der Freigabe", () => {
  const k = baue([VERLETZUNG]);
  assert.deepEqual([k.nachVerletzung.abMontag, k.nachVerletzung.vorher], [MONTAG, 360]);
  assert.deepEqual([grenzeFuer(MONTAG, k).grenze, grenzeFuer(MONTAG, k).grund], [216, "verletzung"]);
  const l = k.jeSportart.sportarten.find((s) => s.familie === "lauf");
  assert.deepEqual([l.nachVerletzung.abMontag, l.nachVerletzung.vorher], [vor(1), 240]);
  assert.deepEqual([sportGrenzeFuer(MONTAG, l, MONTAG).grenze, sportGrenzeFuer(MONTAG, l, MONTAG).grund], [144, "verletzung"], "letzte Woche lief er nicht: er beginnt bei 60 %");

  // Noch offen: der ganze Umfang waechst nicht, die Grenze fuers Laufen steht schon.
  const offen = baue([{ ...VERLETZUNG, ende: undefined }]);
  assert.equal(offen.nachVerletzung, null);
  assert.equal(sportGrenzeFuer(MONTAG, offen.jeSportart.sportarten.find((s) => s.familie === "lauf"), MONTAG).grund, "verletzung");

  const ohne = baue([]);
  assert.equal(ohne.nachVerletzung, null);
  assert.ok(grenzeFuer(MONTAG, ohne).grenze < 216);
});

test("Aus dem Profil: ist der Weg vorbei oder war davor nichts, gibt es keinen", () => {
  const am = (von, locker, ende) => [{ ...VERLETZUNG, seit: von, stufeSeit: locker, ende, verlauf: [{ am: von, stufe: "pause" }, { am: locker, stufe: "locker" }] }];
  const lange = Array.from({ length: 24 }, (_, i) => einheit(vor(24 - i, 2), 120, "cycling"));
  assert.equal(baue(am(vor(16), vor(12), vor(11)), {}, { aktivitaeten: lange }).nachVerletzung?.vorher, 120);
  assert.equal(baue(am(vor(17), vor(13), vor(12)), {}, { aktivitaeten: lange }).nachVerletzung, null, "vor zwoelf Wochen kam er zurueck");
  assert.equal(baue(am(vor(13), vor(6), vor(5))).nachVerletzung, null, "davor gibt es keine Aufzeichnungen");
  assert.equal(baue(am(vor(10), vor(6), vor(5))).nachVerletzung?.vorher, 360);
  // Wer ohne Ziel nur die Form halten will, kommt trotzdem dorthin zurueck, wo er vor der Verletzung war.
  const erhalten = baue([VERLETZUNG], { goal: "", aufnahme: { ab: vor(20) } });
  assert.equal(erhalten.wochenzielMin, 360);
  assert.equal(grenzeFuer(nach(8), erhalten).grenze, 360);
});

test("Aus dem Profil: eine Pause ohne jedes Training in der Verletzung bremst, und zwar ab dem Umfang davor", () => {
  const nurDavor = VERLAUF.filter((e) => e.date < vor(5));
  const heute = shiftIsoDate(MONTAG, 1);
  const k = baue([VERLETZUNG], {}, { heute, aktivitaeten: [...nurDavor, einheit(MONTAG, 30, "cycling")] });
  assert.equal(k.wiedereinstieg?.verletzt, true);
  assert.equal(grenzeFuer(MONTAG, k).grenze, 216, "60 % von 360, nicht der volle Umfang der gesunden Wochen");
  // Begann die Pause erst danach, gehoert sie nicht dazu.
  const ferien = baue([{ ...VERLETZUNG, seit: vor(9), stufeSeit: vor(6), ende: vor(5), verlauf: [{ am: vor(9), stufe: "pause" }, { am: vor(6), stufe: "locker" }] }], {}, { heute, aktivitaeten: [...VERLAUF.filter((e) => e.date < vor(3)), einheit(MONTAG, 30, "cycling")] });
  assert.deepEqual([ferien.wiedereinstieg?.verletzt, ferien.nachVerletzung?.abMontag], [undefined, vor(5)]);
});

// ── WORAUF DIE GRENZE BERUHT ────────────────────────────────────────────────

const erklaert = (k, montag = MONTAG) => /^Worauf die Grenze beruht, in Minuten je Woche: (.*?)\. Fragt er danach/.exec(grundlageText([offeneWoche(k, montag)]))?.[1];

test("Fragt er nach, nennt der Coach den Umfang vor der Verletzung und den Weg dorthin", () => {
  const k = kontext(VERLETZT, { nachVerletzung: WEG });
  assert.equal(erklaert(k), "sein Umfang vor der Verletzung, 400, davon zu Beginn rund 60 %, dann nach jeder Woche, die er schafft, +10 %, bis er wieder dort ist");
  assert.equal(offeneWoche(k, MONTAG).warum, "Weg zurück nach der Verletzung");
  assert.match(erklaert(kontext(VERLETZT, { nachVerletzung: { ...WEG, vorher: 350 } })), /\+10 % \(unter 240 Min \+30 Min\), bis er wieder dort ist$/);
  const entlastungAm = (m) => m === nach(2);
  const mitEntlastung = kontext(VERLETZT, { nachVerletzung: { ...WEG, entlastungAm }, entlastungAm });
  assert.equal(erklaert(mitEntlastung, nach(2)), "sein Umfang vor der Verletzung, 400, davon trägt er zuletzt wieder 264, in der Entlastungswoche höchstens 75 % davon");
  // Diese Zahlen darf der Coach nennen (lib/engines/wochenMinuten.ts).
  assert.ok(grundlageZahlen(k).includes(400));
  assert.ok(grundlageZahlen(baue([VERLETZUNG])).includes(240), "auch die der einzelnen Sportart");
});

test("Hat er mehr bestaetigt, ist das der Grund seiner Grenze, nicht der Schnitt", () => {
  const k = kontext([400, 420, 380, 410], { bestaetigt: () => 500 });
  const text = erklaert(k);
  assert.match(text, /^der Schnitt seiner letzten normalen Wochen, 403 \(.*\), mehr als gerechnet, weil er es nach der Rückfrage selbst so bestätigt hat \(gerechnet wären es höchstens 443\)$/);
  assert.doesNotMatch(text, /je Woche höchstens/);
  assert.match(erklaert(kontext(VERLETZT, { nachVerletzung: WEG, bestaetigt: () => 320 })), /^sein Umfang vor der Verletzung, 400, mehr als gerechnet, .*höchstens 240\)$/);
  // Auch in einer Entlastungswoche: 75 % von 403 waeren 302, seine 350 kommen von ihm.
  const entlastung = kontext([400, 420, 380, 410], { entlastungAm: (m) => m === MONTAG, bestaetigt: () => 350 });
  assert.deepEqual([offeneWoche(entlastung, MONTAG).grenze, offeneWoche(entlastung, MONTAG).gerechnet], [350, 302]);
  assert.match(offeneWoche(entlastung, MONTAG).warum, /^so viel hat er nach der Rückfrage bestätigt, gerechnet wären es höchstens 302 Min/);
  assert.match(erklaert(entlastung), /selbst so bestätigt hat \(gerechnet wären es höchstens 302\)$/);
  assert.equal(offeneWoche(kontext([400, 420, 380, 410], { entlastungAm: (m) => m === MONTAG, bestaetigt: () => 250 }), MONTAG).warum, "Entlastungswoche");
  assert.equal(grundlageDerGrenze({ grund: "bestaetigt" }, MONTAG, kontext([])), null);
});
