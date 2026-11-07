// Der Wochenvolumen-Sprung (5.4 / 15.4).
//
// Diese Kennzahl lag dreimal im Code, dreimal unterschiedlich — und ist
// deshalb an 31 % der geprueften Wochen zu einem ANDEREN Urteil gekommen, je
// nachdem, wer fragte. Morgennachricht und Chat konnten sich am selben Tag
// widersprechen. Es gab dafuer keinen einzigen Test.
//
// Seit dem 07.11.2026 rechnet er in KALENDERWOCHEN (Entscheid Fynn): die
// laufende Woche, Montag bis heute, gegen die Vorwoche — aber nie gegen
// weniger als den Schnitt der vier ganzen Wochen davor. Vorher waren es die
// letzten sieben Tage gegen die sieben davor, und Erich las am Samstag
// "+89 % gegenueber der Vorwoche", weil der Long Run vom Sonntag davor und
// der vom Samstag im selben Fenster lagen.
//
// Die wichtigsten Tests hier sind:
//   - "IDENTISCHE MINUTEN BEI HAERTEREN EINHEITEN" — er trennt die gewaehlte
//     Definition (Minuten x MSK-Faktor) von der naheliegenden, aber falschen
//     (activityLoadMsk, also intensitaetsgetrieben).
//   - "Erichs Wochen" — die echten Minuten vom 28.09. bis 07.11.2026.
//   - "nur EINE Umsetzung im Repo" — genau der Test, der die Divergenz
//     verhindert haette.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { SPRUNG_SCHNITT_WOCHEN, wochenSprung, wochenSprungText, wochenVolumenSprung } from "../lib/trainingLoad.ts";

// Mi 19.08.2026: die laufende Woche beginnt am Mo 17.08., die Vorwoche ist
// Mo 10.08.–So 16.08., die vier ganzen Wochen davor beginnen am Mo 20.07.
const HEUTE = "2026-08-19";

const lauf = (date, min, avgHr = 150) => ({ date, type: "Laufen", durationMin: min, avgHr });
const rad = (date, min, avgHr = 130) => ({ date, type: "Radfahren", durationMin: min, avgHr });
/** Je ein Lauf am Mittwoch der vier Wochen vor der laufenden. Die letzte Zahl ist die Vorwoche. */
const vorwochen = (...min) =>
  ["2026-07-22", "2026-07-29", "2026-08-05", "2026-08-12"].map((d, i) => lauf(d, min[i]));

test("Wochenvolumen-Sprung", async (t) => {
  await t.test("gleiche Minuten wie die Vorwoche ergeben 0 %", () => {
    const a = [...vorwochen(120, 120, 120, 120), lauf("2026-08-17", 60), lauf("2026-08-19", 60)];
    assert.equal(wochenVolumenSprung(a, HEUTE), 0);
  });

  await t.test("eine Verdopplung ergibt +100 %", () => {
    const a = [...vorwochen(60, 60, 60, 60), lauf("2026-08-17", 60), lauf("2026-08-18", 60)];
    assert.equal(wochenVolumenSprung(a, HEUTE), 100);
  });

  await t.test("IDENTISCHE MINUTEN BEI HAERTEREN EINHEITEN ergeben KEINEN Sprung", () => {
    // Der Test, der die Definition festnagelt. Mit `activityLoadMsk`
    // (Stunden x (Puls/Schwelle)² x 100) haette dieselbe Woche einen
    // zweistelligen "Volumensprung" gemeldet — als Aussage ueber VOLUMEN
    // schlicht unwahr, und sie haette das Kriterium mit ACWR korreliert, das
    // aus derselben Groesse gebaut ist. Die 2-von-3-Regel aus 5.4 verliert
    // damit ihre Begruendung ("Kombination aus mehreren Signalen").
    const vorher = ["2026-07-22", "2026-07-29", "2026-08-05", "2026-08-12"].map((d) => lauf(d, 120, 130));
    const dieseWoche = [lauf("2026-08-17", 60, 175), lauf("2026-08-19", 60, 175)];
    assert.equal(wochenVolumenSprung([...dieseWoche, ...vorher], HEUTE), 0);
  });

  await t.test("Rad zaehlt muskuloskelettal weniger als Laufen", () => {
    // 15.4: "nach muskuloskelettaler Last, nicht nach Gesamtstunden — sonst
    // wird eine Woche mit viel Rad-Ergaenzung faelschlich als Risiko geflaggt".
    // 60 Min Laufen in den Vorwochen, 60 Min Rad in dieser: nach Minuten waere
    // das 0 %, muskuloskelettal ist es ein Rueckgang.
    const a = [...vorwochen(60, 60, 60, 60), rad("2026-08-18", 60)];
    const pct = wochenVolumenSprung(a, HEUTE);
    assert.ok(pct !== null && pct < 0, `Rad statt Laufen muss ein Minus ergeben (war ${pct})`);
  });

  await t.test("ein reiner Radfahrer bekommt denselben Wert wie ein reiner Laeufer", () => {
    // Ein konstanter Faktor kuerzt sich im Verhaeltnis heraus — wichtig, damit
    // die Gewichtung Ein-Sport-Athleten nicht systematisch anders behandelt.
    const tage = ["2026-07-22", "2026-07-29", "2026-08-05", "2026-08-12"];
    const nurLauf = [...tage.map((d) => lauf(d, 60)), lauf("2026-08-18", 120)];
    const nurRad = [...tage.map((d) => rad(d, 60)), rad("2026-08-18", 120)];
    assert.equal(wochenVolumenSprung(nurLauf, HEUTE), 100);
    assert.equal(wochenVolumenSprung(nurLauf, HEUTE), wochenVolumenSprung(nurRad, HEUTE));
  });

  await t.test("die Woche beginnt am Montag: der Sonntag davor gehoert zur Vorwoche", () => {
    // Genau die Grenze, an der das alte Fenster kippte. Der Lauf am So 16.08.
    // ist Vorwoche, der am Mo 17.08. laufende Woche — egal, welcher Tag heute ist.
    const s = wochenSprung([lauf("2026-08-16", 90), lauf("2026-08-17", 30)], HEUTE);
    assert.equal(s.montag, "2026-08-17");
    assert.equal(s.laufend, 30);
    assert.equal(s.vorwoche, 90);
    // Heute ist der letzte Tag, der zaehlt — ein Eintrag fuer morgen nicht.
    assert.equal(wochenSprung([lauf("2026-08-20", 60), lauf("2026-08-12", 60)], HEUTE).laufend, 0);
  });

  await t.test("der Schnitt umfasst genau vier ganze Wochen: Mo 20.07. zaehlt, So 19.07. nicht", () => {
    assert.equal(SPRUNG_SCHNITT_WOCHEN, 4);
    const mit = wochenSprung([lauf("2026-07-20", 400), lauf("2026-08-12", 100)], HEUTE);
    assert.equal(mit.schnitt, 125, "(400 + 0 + 0 + 100) / 4");
    const ohne = wochenSprung([lauf("2026-07-19", 400), lauf("2026-08-12", 100)], HEUTE);
    assert.equal(ohne.schnitt, 25, "der Sonntag davor liegt in der fuenften Woche");
  });

  await t.test("die Vorwoche ist die Basis, nie weniger als der Schnitt der vier Wochen", () => {
    // Nach einer Entlastungswoche (R-02: 30-35 % weniger) geht die naechste
    // zurueck aufs gewohnte Niveau. Gegen die Entlastungswoche allein waeren
    // das +43 % und jedes Mal ein Sprung; gegen den Schnitt sind es +8 %.
    const nachDeload = [...vorwochen(400, 400, 400, 280), lauf("2026-08-17", 200), lauf("2026-08-19", 200)];
    const s = wochenSprung(nachDeload, HEUTE);
    assert.equal(s.vorwoche, 280);
    assert.equal(s.schnitt, 370);
    assert.equal(s.basis, 370);
    assert.equal(s.prozent, 8);
    // Steigt das Volumen von Woche zu Woche, liegt die Vorwoche ueber dem
    // Schnitt — dann ist sie die Basis, und +10 % pro Woche bleibt die Grenze.
    const steigend = wochenSprung([...vorwochen(300, 330, 360, 400), lauf("2026-08-18", 460)], HEUTE);
    assert.equal(steigend.basis, 400);
    assert.equal(steigend.prozent, 15);
  });

  await t.test("leere Vorwoche ergibt null, nicht unendlich", () => {
    // Ein Wiedereinstieg ist kein Risiko im Sinne von 5.4 — dafuer ist
    // Abschnitt 11 zustaendig. Das gilt auch, wenn die Wochen davor voll
    // waren: nach einer Woche Pause greift der Schnitt nicht als Basis.
    assert.equal(wochenVolumenSprung([lauf("2026-08-18", 90)], HEUTE), null);
    assert.equal(wochenVolumenSprung([], HEUTE), null);
    assert.equal(wochenVolumenSprung([...vorwochen(300, 300, 300, 0).filter((a) => a.durationMin > 0), lauf("2026-08-18", 90)], HEUTE), null);
  });

  await t.test("Einheiten ohne Puls veraendern den Wert nicht", () => {
    // Folgt aus der Definition: es gehen nur Minuten und Sportart ein. Damit
    // bewegt sich die Kennzahl NICHT, bloss weil eine Woche von gemessenen auf
    // ungemessene Einheiten wechselt — bei einer intensitaetsbasierten
    // Definition waere genau das passiert.
    const mit = [...vorwochen(60, 60, 60, 60), lauf("2026-08-18", 60, 150)];
    const ohne = [...vorwochen(60, 60, 60, 60).map((a) => ({ ...a, avgHr: null })), lauf("2026-08-18", 60, null)];
    assert.equal(wochenVolumenSprung(mit, HEUTE), wochenVolumenSprung(ohne, HEUTE));
  });
});

// ── Erichs Wochen, 28.09. bis 07.11.2026 ────────────────────────────────────
//
// Die zusammengefuehrten Einheiten aus der Produktion (nur Datum, Sportart,
// Minuten). Sein Long Run lag am Sa 24.10., am So 01.11. und am Sa 07.11.
// Nach dem Lauf am 07.11. meldete der Coach "+89 % Volumen gegenueber der
// Vorwoche" und stufte den Dienstag herab.
const ERICH = [
  ["2026-09-28", "running", 33], ["2026-09-30", "running", 43], ["2026-10-01", "running", 49],
  ["2026-10-01", "strength_training", 39], ["2026-10-02", "road_biking", 57], ["2026-10-03", "road_biking", 242],
  ["2026-10-04", "running", 44],
  ["2026-10-06", "running", 54], ["2026-10-06", "strength_training", 52], ["2026-10-07", "running", 57],
  ["2026-10-08", "running", 65], ["2026-10-08", "strength_training", 29], ["2026-10-09", "running", 94],
  ["2026-10-10", "running", 116],
  ["2026-10-13", "running", 48], ["2026-10-13", "strength_training", 41], ["2026-10-14", "running", 50],
  ["2026-10-15", "running", 95], ["2026-10-16", "cycling", 60], ["2026-10-17", "running", 110],
  ["2026-10-20", "running", 45], ["2026-10-21", "running", 54], ["2026-10-22", "running", 88],
  ["2026-10-23", "indoor_cycling", 60], ["2026-10-24", "running", 108], ["2026-10-25", "running", 50],
  ["2026-10-27", "running", 64], ["2026-10-27", "strength_training", 32], ["2026-10-28", "running", 76],
  ["2026-10-30", "indoor_cycling", 60], ["2026-11-01", "running", 105], ["2026-11-01", "running", 1],
  ["2026-11-03", "running", 63], ["2026-11-03", "strength_training", 39], ["2026-11-04", "running", 62],
  ["2026-11-05", "running", 83], ["2026-11-06", "Rad", 1], ["2026-11-06", "cycling", 60],
  ["2026-11-07", "running", 99],
].map(([date, type, durationMin]) => ({ date, type, durationMin, avgHr: null }));

test("Erichs Wochen: kein Sprung am Samstag, wo das alte Fenster +89 % meldete", () => {
  // Zum Vergleich die alte Rechnung, hier nachgebaut: die sieben Tage bis
  // heute gegen die sieben davor. Sie zeigt, wogegen der Test schuetzt.
  const gewicht = (a) => a.durationMin * (/bik|cycl|rad/i.test(a.type) ? 0.6 : 1);
  const summe = (von, bis) => ERICH.filter((a) => a.date >= von && a.date <= bis).reduce((s, a) => s + gewicht(a), 0);
  const rollierend = (diese, vorige) => Math.round(((diese - vorige) / vorige) * 100);
  assert.equal(rollierend(summe("2026-11-01", "2026-11-07"), summe("2026-10-25", "2026-10-31")), 89, "Sa 07.11. alt");
  assert.equal(rollierend(summe("2026-10-25", "2026-10-31"), summe("2026-10-18", "2026-10-24")), -22, "Sa 31.10. alt");

  const s = wochenSprung(ERICH, "2026-11-07");
  assert.equal(s.montag, "2026-11-02");
  assert.equal(s.laufend, 383, "Mo 02.11. bis Sa 07.11.");
  assert.equal(s.vorwoche, 314, "Mo 26.10. bis So 01.11. — leichter, die Donnerstag-Kraft fiel aus");
  assert.equal(s.schnitt, 386, "Schnitt der Wochen ab 05.10., 12.10., 19.10. und 26.10.");
  assert.equal(s.prozent, -1, "gegen die Vorwoche allein waeren es +22 %");
  // Und an keinem Tag dieser Woche ein Sprung — am Sonntag (Ruhetag) derselbe Wert.
  for (const tag of ["2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06", "2026-11-07", "2026-11-08"]) {
    const p = wochenVolumenSprung(ERICH, tag);
    assert.ok(p !== null && p <= 10, `${tag}: ${p} %`);
  }
  assert.equal(wochenVolumenSprung(ERICH, "2026-11-08"), -1);
});

test("der Satz fuer den Coach nennt die Wochen und die Basis, keine Minuten", () => {
  const sa = wochenSprungText(wochenSprung(ERICH, "2026-11-07"));
  assert.equal(
    sa,
    "Woche Mo 02.11. bis heute -1 % gegen den Schnitt der 4 Wochen davor (Mo 05.10.–So 01.11.), weil er über der Vorwoche liegt" +
      " — in Trainingsminuten, Rad und Schwimmen schwächer gewichtet; die Woche läuft bis So 08.11.",
  );
  // Am Sonntag laeuft die Woche nicht mehr weiter.
  assert.doesNotMatch(wochenSprungText(wochenSprung(ERICH, "2026-11-08")), /läuft bis/);
  // Liegt die Vorwoche ueber dem Schnitt, heisst die Basis so.
  const steigend = wochenSprung([...vorwochen(300, 330, 360, 400), lauf("2026-08-18", 460)], HEUTE);
  assert.match(wochenSprungText(steigend), /^Woche Mo 17\.08\. bis heute \+15 % gegen die ganze Vorwoche \(Mo 10\.08\.–So 16\.08\.\)/);
  assert.match(wochenSprungText(wochenSprung([lauf("2026-08-18", 60)], HEUTE)), /nicht berechenbar/);
});

test("es gibt nur EINE Umsetzung im Repo", () => {
  // Der Test, der die Divergenz verhindert haette. Frueher rechneten
  // lib/coach.ts, lib/engines/state.ts und lib/overload.ts (zweimal) jeweils
  // ihre eigene Variante — mit drei verschiedenen Fenstern und zwei
  // verschiedenen Massstaeben.
  //
  // Geprueft wird namentlich, nicht per Textmuster ueber den Rechenweg: eine
  // erste Fassung suchte nach "Minutensumme plus Vorwochen-Offset" und meldete
  // prompt drei Fehlalarme — Wochensummen fuer die Anzeige, Minuten je
  // Sportart, und Kommentar-Prosa wie "Tage 8-14" und "R-14". Ein Test, der
  // bei jeder Umformulierung anschlaegt, wird abgeschaltet statt gelesen.
  const wurzel = new URL("../lib/", import.meta.url);
  const treffer = [];
  const scan = (unterordner) => {
    for (const e of readdirSync(new URL(unterordner, wurzel), { withFileTypes: true })) {
      if (e.isDirectory()) {
        scan(`${unterordner}${e.name}/`);
        continue;
      }
      if (!e.name.endsWith(".ts")) continue;
      const text = readFileSync(new URL(`${unterordner}${e.name}`, wurzel), "utf8");
      // Die drei Namen, unter denen die Kopien liefen.
      if (/\bfunction\s+(weeklyVolumeJump|weeklyVolumeJumpPct)\b/.test(text)) {
        treffer.push(`lib/${unterordner}${e.name}`);
      }
    }
  };
  scan("");
  assert.deepEqual(treffer, [], `eigene Wochenvolumen-Rechnung gefunden in: ${treffer.join(", ")}`);
});
